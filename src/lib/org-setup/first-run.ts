export const FIRST_RUN_SETTINGS_KEY = 'org.setup.progress';

/** Client + layout listen for this after a first-run POST so the banner can hide without a full reload. */
export const FIRST_RUN_UPDATED_EVENT = 'stride:first-run-updated';

export const DEFAULT_KE_LEAVE_TYPES = [
  { name: 'Annual', daysPerYear: 21, color: '#043d4a' },
  { name: 'Sick', daysPerYear: 7, color: '#b45309' },
  { name: 'Maternity', daysPerYear: 90, color: '#7c3aed' },
  { name: 'Paternity', daysPerYear: 14, color: '#0369a1' },
  { name: 'Compassionate', daysPerYear: 5, color: '#b91c1c' },
  { name: 'Unpaid', daysPerYear: 0, color: '#525252' },
] as const;

export type FirstRunSelfEmployee = {
  firstName: string;
  lastName: string;
  jobTitle?: string;
  email?: string;
};

export type FirstRunSelfProfile = FirstRunSelfEmployee & {
  name: string;
  email: string;
  jobTitle: string;
  alreadyEmployee: boolean;
};

export function splitPersonName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: parts[0] };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

export function notifyFirstRunUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(FIRST_RUN_UPDATED_EVENT));
}

export type FirstRunProgress = {
  entity: boolean;
  leaveTypes: boolean;
  payCalendar: boolean;
  staff: boolean;
};

export function firstRunComplete(progress: FirstRunProgress): boolean {
  return progress.entity && progress.leaveTypes && progress.payCalendar && progress.staff;
}

export function sanitizeFirstRunProgress(value: unknown): FirstRunProgress {
  const raw = (value ?? {}) as Record<string, unknown>;
  return {
    entity: Boolean(raw.entity),
    leaveTypes: Boolean(raw.leaveTypes),
    payCalendar: Boolean(raw.payCalendar),
    staff: Boolean(raw.staff),
  };
}
