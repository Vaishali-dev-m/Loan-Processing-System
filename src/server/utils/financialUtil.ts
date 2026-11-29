import crypto from 'node:crypto';

export function calculateDtiRatio(
  requestedAmountCents: number,
  termMonths: number,
  annualIncomeCents: number,
  existingMonthlyDebtCents: number
): number {
  const estimatedAnnualRate = 0.075;
  const monthlyRate = estimatedAnnualRate / 12;
  const factor = Math.pow(1 + monthlyRate, termMonths);
  const estimatedPaymentCents =
    (requestedAmountCents * (monthlyRate * factor)) / (factor - 1);
  const monthlyIncomeCents = Math.max(annualIncomeCents / 12, 1);
  const ratio = (existingMonthlyDebtCents + estimatedPaymentCents) / monthlyIncomeCents;
  return Math.round(ratio * 1000) / 1000;
}

export function computeRiskScore(creditScore: number, dtiRatio: number): number {
  const creditComponent = ((creditScore - 300) / 550) * 65;
  const dtiPenalty = Math.min(Math.max(dtiRatio, 0), 1) * 35;
  return Math.max(1, Math.min(100, Math.round(creditComponent + (35 - dtiPenalty))));
}

export function generateLoanReference(existingCount: number): string {
  const year = new Date().getUTCFullYear();
  const seq = String(existingCount + 1).padStart(4, '0');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `LN-${year}-${seq}-${suffix}`;
}
