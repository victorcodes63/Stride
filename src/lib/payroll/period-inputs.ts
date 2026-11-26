/**
 * Leave + attendance that should land on a payroll run for a calendar month.
 */

import { roundKes } from '@/lib/money';

export const PAYROLL_WORKING_DAYS_PER_MONTH = 26;

export type LeaveSpan = {
  startDate: Date;
  endDate: Date;
  days: number;
};

export function overlappingLeaveDays(
  span: LeaveSpan,
  periodStart: Date,
  periodEnd: Date,
): number {
  const start = span.startDate.getTime();
  const end = span.endDate.getTime();
  const from = Math.max(start, periodStart.getTime());
  const toExclusive = Math.min(end + 86_400_000, periodEnd.getTime());
  if (toExclusive <= from) return 0;
  if (start >= periodStart.getTime() && end < periodEnd.getTime()) {
    return Math.max(0, span.days);
  }
  return Math.max(1, Math.floor((toExclusive - from) / 86_400_000));
}

export function isUnpaidLeaveType(type: { name: string; daysPerYear: number }): boolean {
  return type.daysPerYear === 0 || /unpaid/i.test(type.name);
}

export function unpaidLeaveDeductionKes(basicPay: number, unpaidDays: number): number {
  if (basicPay <= 0 || unpaidDays <= 0) return 0;
  const days = Math.min(unpaidDays, PAYROLL_WORKING_DAYS_PER_MONTH);
  return roundKes((days / PAYROLL_WORKING_DAYS_PER_MONTH) * basicPay);
}

export type NamedAmount = { name: string; amount: number };

export function splitPayrollDeductions(deductions: NamedAmount[]): { unpaid: number; other: number } {
  let unpaid = 0;
  let other = 0;
  for (const row of deductions) {
    const amount = Number(row.amount) || 0;
    if (/unpaid/i.test(row.name)) unpaid += amount;
    else other += amount;
  }
  return { unpaid, other };
}

export function taxableEmploymentGross(basicPlusAllowances: number, unpaidDeduction: number): number {
  return Math.max(0, roundKes(basicPlusAllowances - Math.max(0, unpaidDeduction)));
}

export function unpaidDaysFromLeaves(
  leaves: Array<{
    employeeId: string;
    startDate: Date;
    endDate: Date;
    days: number;
    leaveType: { name: string; daysPerYear: number };
  }>,
  employeeId: string,
  periodStart: Date,
  periodEnd: Date,
): number {
  let days = 0;
  for (const leave of leaves) {
    if (leave.employeeId !== employeeId) continue;
    if (!isUnpaidLeaveType(leave.leaveType)) continue;
    days += overlappingLeaveDays(leave, periodStart, periodEnd);
  }
  return days;
}

export function overtimeAmountKes(
  basicPay: number,
  overtimeMinutes: number,
  holidayOvertimeMinutes: number,
): {
  regularMinutes: number;
  holidayMinutes: number;
  regularAmount: number;
  holidayAmount: number;
  totalAmount: number;
  hours: number;
} {
  const holidayMinutes = Math.max(0, holidayOvertimeMinutes);
  const totalMinutes = Math.max(0, overtimeMinutes);
  const regularMinutes = Math.max(0, totalMinutes - holidayMinutes);
  const hourlyRate = basicPay > 0 ? basicPay / (PAYROLL_WORKING_DAYS_PER_MONTH * 8) : 0;
  const regularAmount = roundKes((regularMinutes / 60) * hourlyRate * 1.5);
  const holidayAmount = roundKes((holidayMinutes / 60) * hourlyRate * 2.0);
  return {
    regularMinutes,
    holidayMinutes,
    regularAmount,
    holidayAmount,
    totalAmount: roundKes(regularAmount + holidayAmount),
    hours: Math.round(((regularMinutes + holidayMinutes) / 60) * 100) / 100,
  };
}
