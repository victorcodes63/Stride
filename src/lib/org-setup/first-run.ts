export const FIRST_RUN_SETTINGS_KEY = 'org.setup.progress';

export const DEFAULT_KE_LEAVE_TYPES = [
  { name: 'Annual', daysPerYear: 21, color: '#043d4a' },
  { name: 'Sick', daysPerYear: 7, color: '#b45309' },
  { name: 'Maternity', daysPerYear: 90, color: '#7c3aed' },
  { name: 'Paternity', daysPerYear: 14, color: '#0369a1' },
  { name: 'Compassionate', daysPerYear: 5, color: '#b91c1c' },
  { name: 'Unpaid', daysPerYear: 0, color: '#525252' },
] as const;

export type FirstRunSampleStaff = {
  firstName: string;
  lastName: string;
  jobTitle: string;
  idNumber: string;
  kraPin: string;
  nssfNumber: string;
  bankName: string;
  bankAccountNumber: string;
  baseSalary: number;
};

export const SAMPLE_STAFF: FirstRunSampleStaff[] = [
  {
    firstName: 'Jane',
    lastName: 'Wanjiku',
    jobTitle: 'HR Officer',
    idNumber: '30000001',
    kraPin: 'A001234567K',
    nssfNumber: 'NSSF001',
    bankName: 'KCB',
    bankAccountNumber: '1234567890',
    baseSalary: 85000,
  },
  {
    firstName: 'Peter',
    lastName: 'Otieno',
    jobTitle: 'Accountant',
    idNumber: '30000002',
    kraPin: 'A001234568P',
    nssfNumber: 'NSSF002',
    bankName: 'Equity',
    bankAccountNumber: '2234567890',
    baseSalary: 95000,
  },
  {
    firstName: 'Amina',
    lastName: 'Hassan',
    jobTitle: 'Operations Lead',
    idNumber: '30000003',
    kraPin: 'A001234569A',
    nssfNumber: 'NSSF003',
    bankName: 'Co-operative Bank',
    bankAccountNumber: '3234567890',
    baseSalary: 110000,
  },
  {
    firstName: 'David',
    lastName: 'Mwangi',
    jobTitle: 'Supervisor',
    idNumber: '30000004',
    kraPin: 'A001234570M',
    nssfNumber: 'NSSF004',
    bankName: 'Absa',
    bankAccountNumber: '4234567890',
    baseSalary: 72000,
  },
  {
    firstName: 'Grace',
    lastName: 'Njeri',
    jobTitle: 'Administrator',
    idNumber: '30000005',
    kraPin: 'A001234571G',
    nssfNumber: 'NSSF005',
    bankName: 'NCBA',
    bankAccountNumber: '5234567890',
    baseSalary: 68000,
  },
];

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
