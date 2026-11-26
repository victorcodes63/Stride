import type { Prisma } from '@prisma/client';
import { allocateNextEmployeeNumber, deriveEmployeePrefixFromName } from '@/lib/outsourcing-employee-number';
import { getOrCreatePrimaryWorkspaceClient } from '@/lib/primary-workspace-client';
import { splitPersonName } from '@/lib/org-setup/first-run';

type Tx = Prisma.TransactionClient;

/** Exact fingerprints from the retired first-run “import five staff” seed. */
const LEGACY_SAMPLE_STAFF = [
  { firstName: 'Jane', lastName: 'Wanjiku', idNumber: '30000001', kraPin: 'A001234567K' },
  { firstName: 'Peter', lastName: 'Otieno', idNumber: '30000002', kraPin: 'A001234568P' },
  { firstName: 'Amina', lastName: 'Hassan', idNumber: '30000003', kraPin: 'A001234569A' },
  { firstName: 'David', lastName: 'Mwangi', idNumber: '30000004', kraPin: 'A001234570M' },
  { firstName: 'Grace', lastName: 'Njeri', idNumber: '30000005', kraPin: 'A001234571G' },
] as const;

export type StaffEmployeeIdentity = {
  name: string;
  email: string;
  role: string;
};

export type EnsuredStaffEmployee = {
  id: string;
  created: boolean;
  firstName: string;
  lastName: string;
  jobTitle: string | null;
  email: string | null;
};

function defaultJobTitle(role: string): string {
  return role === 'admin' ? 'Administrator' : 'Staff';
}

export async function findEmployeeByStaffEmail(
  tx: Tx,
  organizationId: string,
  email: string,
) {
  const normalised = email.trim();
  if (!normalised) return null;
  return tx.employee.findFirst({
    where: {
      organizationId,
      email: { equals: normalised, mode: 'insensitive' },
    },
    select: { id: true, firstName: true, lastName: true, jobTitle: true, email: true },
  });
}

/**
 * Anyone who can sign into an organisation belongs in the employee directory.
 * Creates a name + email record only — never invents KRA / NSSF / SHIF / bank.
 */
export async function ensureEmployeeForStaffUser(
  tx: Tx,
  organizationId: string,
  staff: StaffEmployeeIdentity,
): Promise<EnsuredStaffEmployee | null> {
  if (staff.role === 'viewer') return null;
  const email = staff.email.trim();
  if (!email) return null;

  const existing = await findEmployeeByStaffEmail(tx, organizationId, email);
  if (existing) {
    return { ...existing, created: false };
  }

  const { firstName, lastName } = splitPersonName(staff.name);
  if (!firstName || !lastName) return null;

  const workspace = await getOrCreatePrimaryWorkspaceClient(tx, organizationId);
  const prefix = workspace.employeeNumberPrefix?.trim() || deriveEmployeePrefixFromName(workspace.name);
  const employeeNumber = await allocateNextEmployeeNumber(tx, workspace.id, prefix);
  const jobTitle = defaultJobTitle(staff.role);

  const created = await tx.employee.create({
    data: {
      organizationId,
      outsourcingClientId: workspace.id,
      employeeNumber,
      firstName,
      lastName,
      email: email.toLowerCase(),
      jobTitle,
      employmentStatus: 'active',
      dateOfJoining: new Date(),
    },
    select: { id: true, firstName: true, lastName: true, jobTitle: true, email: true },
  });

  return { ...created, created: true };
}

/** Remove unused first-run ghost employees. Skip any that already have payroll or leave. */
export async function purgeLegacySampleStaff(tx: Tx, organizationId: string): Promise<number> {
  const ghosts = await tx.employee.findMany({
    where: {
      organizationId,
      OR: LEGACY_SAMPLE_STAFF.map((person) => ({
        firstName: person.firstName,
        lastName: person.lastName,
        idNumber: person.idNumber,
        kraPin: person.kraPin,
      })),
    },
    select: {
      id: true,
      _count: { select: { payrolls: true, leaveApplications: true } },
    },
  });
  const unusedIds = ghosts
    .filter((row) => row._count.payrolls === 0 && row._count.leaveApplications === 0)
    .map((row) => row.id);
  if (unusedIds.length === 0) return 0;
  const deleted = await tx.employee.deleteMany({
    where: { organizationId, id: { in: unusedIds } },
  });
  return deleted.count;
}
