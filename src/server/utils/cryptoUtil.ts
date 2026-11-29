import crypto from 'node:crypto';
import type { Role } from '../../shared/types.ts';
import { ROLES } from '../../shared/types.ts';
import { appConfig } from '../config/appConfig.ts';

export interface AccessTokenPayload {
  sub: string;
  jti: string;
  role: Role;
  iat: number;
  exp: number;
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    const { N, r, p, keyLength } = appConfig.security.scryptParams;
    crypto.scrypt(password, salt, keyLength, { N, r, p }, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) {
      resolve(false);
      return;
    }
    const expectedKey = Buffer.from(keyHex, 'hex');
    const { N, r, p, keyLength } = appConfig.security.scryptParams;
    crypto.scrypt(password, salt, keyLength, { N, r, p }, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      if (derivedKey.length !== expectedKey.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(derivedKey, expectedKey));
    });
  });
}

export function verifyConfiguredAdminPasscode(candidate: string): boolean {
  const configured = appConfig.security.getAdminPasscode();
  if (!configured) {
    return true;
  }
  const candidateDigest = crypto.createHash('sha256').update(candidate).digest();
  const configuredDigest = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(candidateDigest, configuredDigest);
}

export function hasConfiguredAdminPasscode(): boolean {
  return appConfig.security.getAdminPasscode() !== null;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64').toString('utf8');
}

export function signAccessToken(
  claims: { sub: string; jti: string; role: Role },
  ttlSeconds: number = appConfig.security.jwtTtlSeconds
): { token: string; expiresAt: string } {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + ttlSeconds;
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: claims.sub,
      jti: claims.jti,
      role: claims.role,
      iat: nowSec,
      exp: expSec,
    })
  );
  const unsigned = `${header}.${payload}`;
  const signature = crypto
    .createHmac('sha256', appConfig.security.getSigningSecret())
    .update(unsigned)
    .digest();

  return {
    token: `${unsigned}.${base64UrlEncode(signature)}`,
    expiresAt: new Date(expSec * 1000).toISOString(),
  };
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }
  const [headerPart, payloadPart, sigPart] = parts;
  if (!headerPart || !payloadPart || !sigPart) {
    return null;
  }

  const unsigned = `${headerPart}.${payloadPart}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', appConfig.security.getSigningSecret()).update(unsigned).digest()
  );

  const actualBuf = Buffer.from(sigPart, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsedHeader = JSON.parse(base64UrlDecode(headerPart)) as { alg?: string; typ?: string };
    if (parsedHeader.alg !== 'HS256' || parsedHeader.typ !== 'JWT') {
      return null;
    }
    const parsedPayload = JSON.parse(base64UrlDecode(payloadPart)) as Partial<AccessTokenPayload>;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      typeof parsedPayload.sub !== 'string' ||
      typeof parsedPayload.jti !== 'string' ||
      typeof parsedPayload.role !== 'string' ||
      !ROLES.includes(parsedPayload.role as Role) ||
      typeof parsedPayload.exp !== 'number' ||
      typeof parsedPayload.iat !== 'number' ||
      parsedPayload.exp <= nowSec
    ) {
      return null;
    }
    return parsedPayload as AccessTokenPayload;
  } catch {
    return null;
  }
}
