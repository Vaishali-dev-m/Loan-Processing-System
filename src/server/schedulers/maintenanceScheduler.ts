import { appConfig } from '../config/appConfig.ts';
import { auditLogRepository } from '../repositories/AuditLogRepository.ts';
import { loanRepository } from '../repositories/LoanRepository.ts';
import { sessionRepository } from '../repositories/SessionRepository.ts';
import { userRepository } from '../repositories/UserRepository.ts';

export interface MaintenanceCycleReport {
  ranAt: string;
  purgedSessions: number;
  releasedLockouts: number;
  overdueUnderwritingCount: number;
}

class MaintenanceScheduler {
  private timer: NodeJS.Timeout | null = null;
  private lastReport: MaintenanceCycleReport | null = null;
  private totalRuns = 0;

  runMaintenanceCycle(nowDate = new Date()): MaintenanceCycleReport {
    const nowIso = nowDate.toISOString();
    const revokedBeforeIso = new Date(
      nowDate.getTime() - appConfig.scheduler.revokedSessionRetentionMs
    ).toISOString();
    const slaThresholdIso = new Date(
      nowDate.getTime() - appConfig.scheduler.underwritingSlaHours * 60 * 60 * 1000
    ).toISOString();

    const purgedSessions = sessionRepository.purgeExpiredAndStale(nowIso, revokedBeforeIso);
    const releasedLockouts = userRepository.clearExpiredLockouts(nowIso);
    const overdueLoans = loanRepository.findOverdueUnderwriting(slaThresholdIso);

    for (const loan of overdueLoans) {
      auditLogRepository.append({
        actorId: 'SYSTEM_SCHEDULER',
        actorEmail: 'scheduler@system.local',
        actorRole: 'SYSTEM',
        action: 'SLA_UNDERWRITING_OVERDUE',
        resourceType: 'loan_application',
        resourceId: loan.id,
        outcome: 'SUCCESS',
        httpStatus: 200,
        details: {
          referenceCode: loan.reference_code,
          lastUpdatedAt: loan.updated_at,
          slaHours: appConfig.scheduler.underwritingSlaHours,
        },
        ipAddress: '127.0.0.1',
      });
    }

    if (purgedSessions > 0 || releasedLockouts > 0 || overdueLoans.length > 0) {
      auditLogRepository.append({
        actorId: 'SYSTEM_SCHEDULER',
        actorEmail: 'scheduler@system.local',
        actorRole: 'SYSTEM',
        action: 'MAINTENANCE_CYCLE_COMPLETED',
        resourceType: 'scheduler',
        outcome: 'SUCCESS',
        httpStatus: 200,
        details: {
          purgedSessions,
          releasedLockouts,
          overdueUnderwritingCount: overdueLoans.length,
        },
        ipAddress: '127.0.0.1',
      });
    }

    const report: MaintenanceCycleReport = {
      ranAt: nowIso,
      purgedSessions,
      releasedLockouts,
      overdueUnderwritingCount: overdueLoans.length,
    };
    this.lastReport = report;
    this.totalRuns += 1;
    return report;
  }

  start(intervalMs = appConfig.scheduler.maintenanceIntervalMs): void {
    if (this.timer) {
      return;
    }
    this.runMaintenanceCycle();
    this.timer = setInterval(() => {
      try {
        this.runMaintenanceCycle();
      } catch (err) {
        console.error('Scheduled maintenance task failed:', err);
      }
    }, intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getStatus(): {
    running: boolean;
    intervalMs: number;
    totalRuns: number;
    lastReport: MaintenanceCycleReport | null;
  } {
    return {
      running: this.timer !== null,
      intervalMs: appConfig.scheduler.maintenanceIntervalMs,
      totalRuns: this.totalRuns,
      lastReport: this.lastReport,
    };
  }
}

export const maintenanceScheduler = new MaintenanceScheduler();
