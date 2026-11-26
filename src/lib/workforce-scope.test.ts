import { describe, expect, it } from 'vitest';
import {
  employeeWorkforceWhere,
  explicitClientId,
  isAllClientsId,
  outsourcingClientScope,
  payrollEmployeeWhere,
} from './workforce-scope';

describe('workforce scope', () => {
  it('treats missing and all as org-wide', () => {
    expect(isAllClientsId(null)).toBe(true);
    expect(isAllClientsId('all')).toBe(true);
    expect(isAllClientsId('ALL')).toBe(true);
    expect(explicitClientId('all')).toBeNull();
    expect(explicitClientId('client-1')).toBe('client-1');
    expect(outsourcingClientScope('all')).toEqual({});
    expect(outsourcingClientScope('client-1')).toEqual({ outsourcingClientId: 'client-1' });
  });

  it('lists every employee unless a client is requested', () => {
    expect(employeeWorkforceWhere('org-1')).toEqual({
      organizationId: 'org-1',
      client: { organizationId: 'org-1' },
    });
    expect(employeeWorkforceWhere('org-1', 'client-9', { employmentStatus: 'active' })).toEqual({
      organizationId: 'org-1',
      client: { organizationId: 'org-1' },
      outsourcingClientId: 'client-9',
      employmentStatus: 'active',
    });
  });

  it('internal payroll is org-wide; outsourcing payroll is client-scoped', () => {
    expect(payrollEmployeeWhere('internal', 'org-1', 'ignored-client')).toEqual({
      organizationId: 'org-1',
      client: { organizationId: 'org-1' },
    });
    expect(payrollEmployeeWhere('outsourcing', 'org-1', 'client-9')).toEqual({
      organizationId: 'org-1',
      client: { organizationId: 'org-1' },
      outsourcingClientId: 'client-9',
    });
  });
});
