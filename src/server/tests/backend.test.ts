import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createBackendApp } from '../app.ts';
import { closeDatabase, getDb } from '../config/databaseConfig.ts';
import { maintenanceScheduler } from '../schedulers/maintenanceScheduler.ts';
import {
  hashPassword,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
} from '../utils/cryptoUtil.ts';
import { calculateDtiRatio, computeRiskScore } from '../utils/financialUtil.ts';

let server: http.Server;
let baseUrl = '';

async function request(
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {}
): Promise<{ status: number; data: Record<string, any> }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  return { status: res.status, data };
}

before(async () => {
  const app = createBackendApp({ dbPath: ':memory:' });
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address && typeof address === 'object') {
        baseUrl = `http://127.0.0.1:${address.port}/api`;
      }
      resolve();
    });
  });
});

after(async () => {
  maintenanceScheduler.stop();
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  closeDatabase();
});

describe('Utility & Crypto Layer', () => {
  it('hashes and verifies passwords with scrypt and rejects mismatches', async () => {
    const hash = await hashPassword('StrongPass123');
    assert.ok(hash.includes(':'));
    assert.equal(await verifyPassword('StrongPass123', hash), true);
    assert.equal(await verifyPassword('WrongPass123', hash), false);
  });

  it('signs and verifies HS256 JWT tokens and rejects tampered payloads', () => {
    const { token } = signAccessToken({ sub: 'user-1', jti: 'sess-1', role: 'ADMIN' }, 300);
    const decoded = verifyAccessToken(token);
    assert.ok(decoded);
    assert.equal(decoded.sub, 'user-1');
    assert.equal(decoded.role, 'ADMIN');

    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1]}.invalid_signature`;
    assert.equal(verifyAccessToken(tampered), null);
  });

  it('computes DTI ratio and risk scores deterministically', () => {
    const dti = calculateDtiRatio(15_000_000, 60, 24_000_000, 100_000);
    assert.ok(dti > 0 && dti < 1);
    const score = computeRiskScore(780, dti);
    assert.ok(score >= 70 && score <= 100);
  });
});

describe('Authentication, RBAC, Loan Lifecycle & Scheduler Integration', () => {
  let adminToken = '';
  let applicantToken = '';
  let secondApplicantToken = '';
  let officerToken = '';
  let underwriterToken = '';
  let auditorToken = '';
  let officerUserId = '';
  let loanId = '';

  it('requires authentication on protected routes and validates bootstrap status', async () => {
    const health = await request('GET', '/health');
    assert.equal(health.status, 200);

    const bootstrap = await request('GET', '/auth/bootstrap-status');
    assert.equal(bootstrap.status, 200);
    assert.equal(bootstrap.data.needsAdminClaim, true);

    const unauth = await request('GET', '/loans');
    assert.equal(unauth.status, 401);
    assert.equal(unauth.data.code, 'UNAUTHORIZED');
  });

  it('allows one-time Admin bootstrap claim and blocks duplicate claims', async () => {
    const claim = await request('POST', '/auth/claim-admin', {
      body: {
        email: 'admin@meridian.test',
        fullName: 'Ada Admin',
        password: 'TestPassword123',
      },
    });
    assert.equal(claim.status, 201);
    assert.equal(claim.data.user.role, 'ADMIN');
    adminToken = claim.data.token;

    const dup = await request('POST', '/auth/claim-admin', {
      body: {
        email: 'admin2@meridian.test',
        fullName: 'Duplicate Admin',
        password: 'TestPassword123',
      },
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.data.code, 'CONFLICT');
  });

  it('enforces validation schema errors consistently via global exception handler', async () => {
    const weakPassword = await request('POST', '/auth/register', {
      body: {
        email: 'bad@meridian.test',
        fullName: 'Bad User',
        password: 'short',
      },
    });
    assert.equal(weakPassword.status, 400);
    assert.equal(weakPassword.data.code, 'VALIDATION_ERROR');
  });

  it('registers applicants with least-privilege APPLICANT role and enforces RBAC', async () => {
    const reg1 = await request('POST', '/auth/register', {
      body: {
        email: 'applicant1@meridian.test',
        fullName: 'Alice Applicant',
        password: 'TestPassword123',
      },
    });
    assert.equal(reg1.status, 201);
    assert.equal(reg1.data.user.role, 'APPLICANT');
    applicantToken = reg1.data.token;

    const reg2 = await request('POST', '/auth/register', {
      body: {
        email: 'applicant2@meridian.test',
        fullName: 'Bob Applicant',
        password: 'TestPassword123',
      },
    });
    assert.equal(reg2.status, 201);
    secondApplicantToken = reg2.data.token;

    // Applicant cannot access Admin user directory or Audit trail
    const forbiddenUsers = await request('GET', '/users', { token: applicantToken });
    assert.equal(forbiddenUsers.status, 403);
    assert.equal(forbiddenUsers.data.code, 'FORBIDDEN');

    const forbiddenAudit = await request('GET', '/audit-logs', { token: applicantToken });
    assert.equal(forbiddenAudit.status, 403);
  });

  it('allows Admin to provision Loan Officer, Underwriter, and Auditor accounts', async () => {
    const officer = await request('POST', '/users', {
      token: adminToken,
      body: {
        email: 'officer@meridian.test',
        fullName: 'Owen Officer',
        role: 'LOAN_OFFICER',
        password: 'TestPassword123',
      },
    });
    assert.equal(officer.status, 201);
    officerUserId = officer.data.user.id;

    const uw = await request('POST', '/users', {
      token: adminToken,
      body: {
        email: 'underwriter@meridian.test',
        fullName: 'Uma Underwriter',
        role: 'UNDERWRITER',
        password: 'TestPassword123',
      },
    });
    assert.equal(uw.status, 201);

    const aud = await request('POST', '/users', {
      token: adminToken,
      body: {
        email: 'auditor@meridian.test',
        fullName: 'Arthur Auditor',
        role: 'AUDITOR',
        password: 'TestPassword123',
      },
    });
    assert.equal(aud.status, 201);

    officerToken = (
      await request('POST', '/auth/login', {
        body: { email: 'officer@meridian.test', password: 'TestPassword123' },
      })
    ).data.token;
    underwriterToken = (
      await request('POST', '/auth/login', {
        body: { email: 'underwriter@meridian.test', password: 'TestPassword123' },
      })
    ).data.token;
    auditorToken = (
      await request('POST', '/auth/login', {
        body: { email: 'auditor@meridian.test', password: 'TestPassword123' },
      })
    ).data.token;
  });

  it('executes full loan lifecycle while enforcing ownership, RBAC, and Separation of Duties', async () => {
    // Applicant creates & submits loan
    const created = await request('POST', '/loans', {
      token: applicantToken,
      body: {
        loanType: 'COMMERCIAL',
        requestedAmountCents: 20_000_000,
        termMonths: 60,
        annualIncomeCents: 30_000_000,
        existingMonthlyDebtCents: 150_000,
        creditScore: 765,
        purpose: 'Automated CNC manufacturing equipment',
        submitImmediately: true,
      },
    });
    assert.equal(created.status, 201);
    loanId = created.data.loan.id;
    assert.equal(created.data.loan.status, 'SUBMITTED');

    // Other applicant cannot view someone else's loan
    const crossRead = await request('GET', `/loans/${loanId}`, { token: secondApplicantToken });
    assert.equal(crossRead.status, 403);

    // Loan Officer verifies KYC and moves to underwriting
    const kyc = await request('POST', `/loans/${loanId}/verify-kyc`, { token: officerToken });
    assert.equal(kyc.status, 200);
    assert.equal(kyc.data.loan.status, 'KYC_VERIFIED');

    const startUw = await request('POST', `/loans/${loanId}/start-underwriting`, {
      token: officerToken,
    });
    assert.equal(startUw.status, 200);
    assert.equal(startUw.data.loan.status, 'UNDERWRITING');

    // Internal note hidden from Applicant, visible to Auditor
    const internalNote = await request('POST', `/loans/${loanId}/notes`, {
      token: officerToken,
      body: { visibility: 'INTERNAL', content: 'Verified corporate tax filings.' },
    });
    assert.equal(internalNote.status, 201);

    const applicantView = await request('GET', `/loans/${loanId}`, { token: applicantToken });
    assert.equal(applicantView.status, 200);
    assert.equal(applicantView.data.loan.notes.length, 0);

    const auditorView = await request('GET', `/loans/${loanId}`, { token: auditorToken });
    assert.equal(auditorView.status, 200);
    assert.equal(auditorView.data.loan.notes.length, 1);

    // Loan Officer cannot approve credit
    const officerApprove = await request('POST', `/loans/${loanId}/decision`, {
      token: officerToken,
      body: { decision: 'APPROVED', approvedRateBps: 650, decisionNotes: 'Blocked' },
    });
    assert.equal(officerApprove.status, 403);

    // Underwriter approves credit
    const uwApprove = await request('POST', `/loans/${loanId}/decision`, {
      token: underwriterToken,
      body: {
        decision: 'APPROVED',
        approvedRateBps: 675,
        decisionNotes: 'Strong cash flow and credit rating',
      },
    });
    assert.equal(uwApprove.status, 200);
    assert.equal(uwApprove.data.loan.status, 'APPROVED');

    // Underwriter cannot disburse funds
    const uwDisburse = await request('POST', `/loans/${loanId}/disburse`, {
      token: underwriterToken,
    });
    assert.equal(uwDisburse.status, 403);

    // Admin disburses approved loan
    const disburse = await request('POST', `/loans/${loanId}/disburse`, { token: adminToken });
    assert.equal(disburse.status, 200);
    assert.equal(disburse.data.loan.status, 'DISBURSED');
  });

  it('enforces Separation of Duties when Admin has own loan', async () => {
    // Give Admin an applicant-owned loan via DB insert? No, Admin lacks loan:create,
    // so simulate officer demoted or applicant promoted to Admin after creating loan:
    const ownLoan = await request('POST', '/loans', {
      token: secondApplicantToken,
      body: {
        loanType: 'PERSONAL',
        requestedAmountCents: 2_000_000,
        termMonths: 36,
        annualIncomeCents: 12_000_000,
        existingMonthlyDebtCents: 50_000,
        creditScore: 740,
        purpose: 'Home solar installation project',
        submitImmediately: true,
      },
    });
    assert.equal(ownLoan.status, 201);
    const secondLoanId = ownLoan.data.loan.id;

    // Promote secondApplicant to LOAN_OFFICER and sign in again
    const usersRes = await request('GET', '/users', { token: adminToken });
    const bob = usersRes.data.users.find((u: any) => u.email === 'applicant2@meridian.test');
    const promote = await request('PATCH', `/users/${bob.id}`, {
      token: adminToken,
      body: { role: 'LOAN_OFFICER' },
    });
    assert.equal(promote.status, 200);

    // Previous token for Bob is immediately revoked!
    const oldTokenCheck = await request('GET', '/auth/me', { token: secondApplicantToken });
    assert.equal(oldTokenCheck.status, 401);

    // New login as Loan Officer Bob cannot verify KYC on Bob's own loan
    const bobLogin = await request('POST', '/auth/login', {
      body: { email: 'applicant2@meridian.test', password: 'TestPassword123' },
    });
    assert.equal(bobLogin.status, 200);
    const sodBlocked = await request('POST', `/loans/${secondLoanId}/verify-kyc`, {
      token: bobLogin.data.token,
    });
    assert.equal(sodBlocked.status, 403);
    assert.match(sodBlocked.data.error, /Separation of duties/i);
  });

  it('locks account after 5 failed logins and scheduler clears expired lockouts & sessions', async () => {
    for (let i = 0; i < 4; i++) {
      const fail = await request('POST', '/auth/login', {
        body: { email: 'auditor@meridian.test', password: 'WrongPassword99' },
      });
      assert.equal(fail.status, 401);
    }
    const fifthFail = await request('POST', '/auth/login', {
      body: { email: 'auditor@meridian.test', password: 'WrongPassword99' },
    });
    assert.equal(fifthFail.status, 423);
    assert.equal(fifthFail.data.code, 'ACCOUNT_LOCKED');

    // Simulate time passing beyond lockout and session expiry
    getDb()
      .prepare(`UPDATE users SET locked_until = ? WHERE email = ?`)
      .run(new Date(Date.now() - 10_000).toISOString(), 'auditor@meridian.test');

    const report = maintenanceScheduler.runMaintenanceCycle();
    assert.equal(report.releasedLockouts, 1);

    const unlockedLogin = await request('POST', '/auth/login', {
      body: { email: 'auditor@meridian.test', password: 'TestPassword123' },
    });
    assert.equal(unlockedLogin.status, 200);

    // Auditor can inspect audit logs and scheduler status
    const audits = await request('GET', '/audit-logs?outcome=DENIED', {
      token: auditorToken,
    });
    assert.equal(audits.status, 200);
    assert.ok(audits.data.logs.length > 0);

    const schedStatus = await request('GET', '/scheduler/status', {
      token: auditorToken,
    });
    assert.equal(schedStatus.status, 200);
    assert.ok(schedStatus.data.totalRuns >= 1);

    // Revoking officer account immediately invalidates officerToken
    const suspend = await request('PATCH', `/users/${officerUserId}`, {
      token: adminToken,
      body: { isActive: false },
    });
    assert.equal(suspend.status, 200);

    const suspendedCheck = await request('GET', '/auth/me', { token: officerToken });
    assert.equal(suspendedCheck.status, 401);
  });
});
