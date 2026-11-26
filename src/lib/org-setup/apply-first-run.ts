import type { Prisma } from '@prisma/client';
import {
  DEFAULT_KE_LEAVE_TYPES,
  FIRST_RUN_SETTINGS_KEY,
  SAMPLE_STAFF,
  firstRunComplete,
  sanitizeFirstRunProgress,
  type FirstRunProgress,
} from '@/lib/org-setup/first-run';
import { allocateNextEmployeeNumber, deriveEmployeePrefixFromName } from '@/lib/outsourcing-employee-number';
import { getOrCreatePrimaryWorkspaceClient } from '@/lib/primary-workspace-client';
import {
  OPERATING_ENTITIES_SETTINGS_KEY,
  invalidateOperatingEntitiesSettingsCache,
  loadOperatingEntitiesSettingsForOrg,
  sanitizeOperatingEntitiesSettings,
} from '@/lib/operating-entities';
import { systemSettingCreate, systemSettingWhere } from '@/lib/system-setting-store';

type Tx = Prisma.TransactionClient;

const ADMIN_SETTINGS_KEY = 'admin.platform.settings';

export type FirstRunStatus = {
  complete: boolean;
  progress: FirstRunProgress;
  counts: {
    employees: number;
    leaveTypes: number;
    staffLeaveTypes: number;
  };
  entity: { legalName: string; kraPin: string };
  payCalendar: { payrollCutoffDay: number };
};

export async function readFirstRunStatus(tx: Tx, organizationId: string): Promise<FirstRunStatus> {
  const [workspace, org, leaveTypes, staffLeaveTypes, employeeCount, settingsRow, progressRow] = await Promise.all([
    tx.outsourcingClient.findFirst({
      where: { organizationId },
      orderBy: { createdAt: 'asc' },
      select: { name: true, kraPin: true },
    }),
    tx.organization.findUnique({
      where: { id: organizationId },
      select: { name: true },
    }),
    tx.leaveType.findMany({
      where: { organizationId },
      select: { name: true, daysPerYear: true },
    }),
    tx.staffLeaveType.findMany({
      where: { organizationId },
      select: { name: true, daysPerYear: true },
    }),
    tx.employee.count({ where: { organizationId } }),
    tx.systemSetting.findUnique({
      where: systemSettingWhere(organizationId, ADMIN_SETTINGS_KEY),
      select: { value: true },
    }),
    tx.systemSetting.findUnique({
      where: systemSettingWhere(organizationId, FIRST_RUN_SETTINGS_KEY),
      select: { value: true },
    }),
  ]);

  const saved = sanitizeFirstRunProgress(progressRow?.value);
  const hasUnpaid =
    leaveTypes.some((t) => t.daysPerYear === 0 || /unpaid/i.test(t.name)) ||
    staffLeaveTypes.some((t) => t.daysPerYear === 0 || /unpaid/i.test(t.name));
  const settings = (settingsRow?.value ?? {}) as Record<string, unknown>;
  const cutoffRaw = Number(settings.payrollCutoffDay);
  const payrollCutoffDay = Number.isFinite(cutoffRaw) ? Math.max(1, Math.min(31, Math.round(cutoffRaw))) : 25;

  const progress: FirstRunProgress = {
    entity: saved.entity || Boolean(workspace?.kraPin?.trim()),
    leaveTypes: saved.leaveTypes || (leaveTypes.length > 0 && hasUnpaid),
    payCalendar: saved.payCalendar || Boolean(settingsRow),
    staff: saved.staff || employeeCount > 0,
  };

  return {
    complete: firstRunComplete(progress),
    progress,
    counts: {
      employees: employeeCount,
      leaveTypes: leaveTypes.length,
      staffLeaveTypes: staffLeaveTypes.length,
    },
    entity: {
      legalName: workspace?.name ?? org?.name ?? '',
      kraPin: workspace?.kraPin ?? '',
    },
    payCalendar: { payrollCutoffDay },
  };
}

async function saveProgress(
  tx: Tx,
  organizationId: string,
  userId: string | null,
  patch: Partial<FirstRunProgress>,
): Promise<FirstRunProgress> {
  const current = await readFirstRunStatus(tx, organizationId);
  const next = { ...current.progress, ...patch };
  await tx.systemSetting.upsert({
    where: systemSettingWhere(organizationId, FIRST_RUN_SETTINGS_KEY),
    update: { value: next as unknown as Prisma.InputJsonValue, updatedByUserId: userId },
    create: systemSettingCreate(
      organizationId,
      FIRST_RUN_SETTINGS_KEY,
      next as unknown as Prisma.InputJsonValue,
      userId,
    ),
  });
  return next;
}

export async function applyEntityStep(
  tx: Tx,
  organizationId: string,
  userId: string | null,
  input: { legalName?: string; kraPin?: string },
): Promise<FirstRunStatus> {
  const legalName = input.legalName?.trim();
  const kraPin = input.kraPin?.trim().toUpperCase();
  if (!legalName) throw Object.assign(new Error('Legal name is required.'), { status: 400 });
  if (!kraPin) throw Object.assign(new Error('KRA PIN is required.'), { status: 400 });

  const workspace = await getOrCreatePrimaryWorkspaceClient(tx, organizationId);
  await tx.outsourcingClient.update({
    where: { id: workspace.id },
    data: { name: legalName, kraPin },
  });

  const current = await loadOperatingEntitiesSettingsForOrg(organizationId, tx);
  const defaultId = current.defaultEntityId || workspace.entityCode || 'ke';
  const entities = current.entities.length
    ? current.entities.map((entity) =>
        entity.id === defaultId || entity.id === workspace.entityCode
          ? { ...entity, legalName, kraPin }
          : entity,
      )
    : [
        {
          id: defaultId,
          legalName,
          countryCode: 'KE' as const,
          currency: workspace.currency || 'KES',
          employeeNumberPrefix: workspace.employeeNumberPrefix || 'EMP',
          isActive: true,
          kraPin,
        },
      ];
  const merged = sanitizeOperatingEntitiesSettings({
    ...current,
    defaultEntityId: defaultId,
    entities,
  });
  await tx.systemSetting.upsert({
    where: systemSettingWhere(organizationId, OPERATING_ENTITIES_SETTINGS_KEY),
    update: { value: merged as unknown as Prisma.InputJsonValue, updatedByUserId: userId },
    create: systemSettingCreate(
      organizationId,
      OPERATING_ENTITIES_SETTINGS_KEY,
      merged as unknown as Prisma.InputJsonValue,
      userId,
    ),
  });
  invalidateOperatingEntitiesSettingsCache(organizationId);
  await saveProgress(tx, organizationId, userId, { entity: true });
  return readFirstRunStatus(tx, organizationId);
}

export async function applyLeaveTypesStep(
  tx: Tx,
  organizationId: string,
  userId: string | null,
): Promise<FirstRunStatus> {
  const [leaveTypes, staffTypes] = await Promise.all([
    tx.leaveType.findMany({ where: { organizationId }, select: { name: true } }),
    tx.staffLeaveType.findMany({ where: { organizationId }, select: { name: true } }),
  ]);
  const haveLeave = new Set(leaveTypes.map((t) => t.name.toLowerCase()));
  const haveStaff = new Set(staffTypes.map((t) => t.name.toLowerCase()));

  const missingLeave = DEFAULT_KE_LEAVE_TYPES.filter((t) => !haveLeave.has(t.name.toLowerCase()));
  if (missingLeave.length > 0) {
    await tx.leaveType.createMany({
      data: missingLeave.map((t) => ({
        organizationId,
        name: t.name,
        daysPerYear: t.daysPerYear,
      })),
    });
  }

  const missingStaff = DEFAULT_KE_LEAVE_TYPES.filter((t) => !haveStaff.has(t.name.toLowerCase()));
  if (missingStaff.length > 0) {
    await tx.staffLeaveType.createMany({
      data: missingStaff.map((t, index) => ({
        organizationId,
        name: t.name,
        daysPerYear: t.daysPerYear,
        color: t.color,
        active: true,
        requiresApproval: t.name !== 'Unpaid',
        sortOrder: index,
      })),
    });
  }

  await saveProgress(tx, organizationId, userId, { leaveTypes: true });
  return readFirstRunStatus(tx, organizationId);
}

export async function applyPayCalendarStep(
  tx: Tx,
  organizationId: string,
  userId: string | null,
  payrollCutoffDayRaw: number,
): Promise<FirstRunStatus> {
  const payrollCutoffDay = Math.max(1, Math.min(31, Math.round(payrollCutoffDayRaw)));
  const existing = await tx.systemSetting.findUnique({
    where: systemSettingWhere(organizationId, ADMIN_SETTINGS_KEY),
    select: { value: true },
  });
  const current = (existing?.value ?? {}) as Record<string, unknown>;
  const next = {
    companyName: typeof current.companyName === 'string' ? current.companyName : 'Stride',
    companyEmail: typeof current.companyEmail === 'string' ? current.companyEmail : 'hr@example.com',
    defaultCurrency: typeof current.defaultCurrency === 'string' ? current.defaultCurrency : 'KES',
    leaveApprovalMode: current.leaveApprovalMode === 'multi' ? 'multi' : 'single',
    requireMfaForAdmins: Boolean(current.requireMfaForAdmins),
    ...current,
    payrollCutoffDay,
  };
  await tx.systemSetting.upsert({
    where: systemSettingWhere(organizationId, ADMIN_SETTINGS_KEY),
    update: { value: next as Prisma.InputJsonValue, updatedByUserId: userId },
    create: systemSettingCreate(organizationId, ADMIN_SETTINGS_KEY, next as Prisma.InputJsonValue, userId),
  });
  await saveProgress(tx, organizationId, userId, { payCalendar: true });
  return readFirstRunStatus(tx, organizationId);
}

export async function applyStaffStep(
  tx: Tx,
  organizationId: string,
  userId: string | null,
): Promise<FirstRunStatus> {
  const workspace = await getOrCreatePrimaryWorkspaceClient(tx, organizationId);
  const existingCount = await tx.employee.count({ where: { organizationId } });
  if (existingCount >= SAMPLE_STAFF.length) {
    await saveProgress(tx, organizationId, userId, { staff: true });
    return readFirstRunStatus(tx, organizationId);
  }

  const prefix = workspace.employeeNumberPrefix?.trim() || deriveEmployeePrefixFromName(workspace.name);
  for (const person of SAMPLE_STAFF) {
    const duplicate = await tx.employee.findFirst({
      where: {
        organizationId,
        OR: [
          { idNumber: person.idNumber },
          { firstName: person.firstName, lastName: person.lastName, jobTitle: person.jobTitle },
        ],
      },
      select: { id: true },
    });
    if (duplicate) continue;
    const employeeNumber = await allocateNextEmployeeNumber(tx, workspace.id, prefix);
    await tx.employee.create({
      data: {
        organizationId,
        outsourcingClientId: workspace.id,
        employeeNumber,
        firstName: person.firstName,
        lastName: person.lastName,
        jobTitle: person.jobTitle,
        idNumber: person.idNumber,
        kraPin: person.kraPin,
        nssfNumber: person.nssfNumber,
        bankName: person.bankName,
        bankAccountNumber: person.bankAccountNumber,
        baseSalary: person.baseSalary,
        employmentStatus: 'active',
        dateOfJoining: new Date(),
      },
    });
  }

  await saveProgress(tx, organizationId, userId, { staff: true });
  return readFirstRunStatus(tx, organizationId);
}

export async function applyAllFirstRunSteps(
  tx: Tx,
  organizationId: string,
  userId: string | null,
  input: { legalName?: string; kraPin?: string; payrollCutoffDay?: number },
): Promise<FirstRunStatus> {
  await applyEntityStep(tx, organizationId, userId, {
    legalName: input.legalName,
    kraPin: input.kraPin,
  });
  await applyLeaveTypesStep(tx, organizationId, userId);
  await applyPayCalendarStep(tx, organizationId, userId, input.payrollCutoffDay ?? 25);
  return applyStaffStep(tx, organizationId, userId);
}
