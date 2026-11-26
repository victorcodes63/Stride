import type { Prisma } from '@prisma/client';
import type { NextRequest } from 'next/server';
import type { PayrollScope } from '@/lib/payroll-api/scope';

/**
 * Company workforce is every Employee in the organisation.
 * A specific OutsourcingClient is only applied when the caller asks for one
 * (HR Outsourcing client switcher). Internal People / payroll / T&A must not
 * hide staff that live on a non-primary client row.
 */
export function isAllClientsId(value: string | null | undefined): boolean {
  const t = value?.trim().toLowerCase();
  return !t || t === 'all';
}

/** Explicit end-client id, or null when the caller wants the whole organisation. */
export function explicitClientId(value: string | null | undefined): string | null {
  const t = value?.trim();
  if (!t || t.toLowerCase() === 'all') return null;
  return t;
}

export function outsourcingClientScope(
  requestedClientId?: string | null,
): { outsourcingClientId: string } | Record<string, never> {
  const id = explicitClientId(requestedClientId);
  return id ? { outsourcingClientId: id } : {};
}

export function employeeWorkforceWhere(
  organizationId: string,
  requestedClientId?: string | null,
  extra?: Prisma.EmployeeWhereInput,
): Prisma.EmployeeWhereInput {
  const requested = requestedClientId?.trim();
  return {
    organizationId,
    client: { organizationId },
    ...(requested && requested.toLowerCase() !== 'all' ? { outsourcingClientId: requested } : {}),
    ...extra,
  };
}

export function departmentWorkforceWhere(
  organizationId: string,
  requestedClientId?: string | null,
): Prisma.DepartmentWhereInput {
  const requested = requestedClientId?.trim();
  return {
    organizationId,
    ...(requested && requested.toLowerCase() !== 'all' ? { outsourcingClientId: requested } : {}),
  };
}

export function payrollEmployeeWhere(
  scope: PayrollScope,
  organizationId: string,
  clientId: string | null,
  extra?: Prisma.EmployeeWhereInput,
): Prisma.EmployeeWhereInput {
  if (scope === 'internal') {
    return employeeWorkforceWhere(organizationId, null, extra);
  }
  return employeeWorkforceWhere(organizationId, clientId, extra);
}

export function requestedClientIdFrom(
  request: Pick<NextRequest, 'nextUrl'>,
  bodyClientId?: string | null,
): string | null {
  return bodyClientId ?? request.nextUrl.searchParams.get('clientId');
}
