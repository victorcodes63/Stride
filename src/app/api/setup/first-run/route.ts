import { NextRequest, NextResponse } from 'next/server';
import {
  applyAllFirstRunSteps,
  applyEntityStep,
  applyLeaveTypesStep,
  applyPayCalendarStep,
  applyStaffStep,
  withFirstRunSelf,
} from '@/lib/org-setup/apply-first-run';
import { splitPersonName } from '@/lib/org-setup/first-run';
import { withTenant } from '@/lib/tenant-api';

export const dynamic = 'force-dynamic';

function canSetup(role: string): boolean {
  return role === 'admin' || role === 'staff';
}

const NO_STORE = { 'Cache-Control': 'no-store' };

function staffSelfFields(staff: { name: string; email: string }, body: Record<string, unknown>) {
  const fromAccount = splitPersonName(staff.name);
  const firstName =
    typeof body.firstName === 'string' && body.firstName.trim() ? body.firstName.trim() : fromAccount.firstName;
  const lastName =
    typeof body.lastName === 'string' && body.lastName.trim() ? body.lastName.trim() : fromAccount.lastName;
  const jobTitle = typeof body.jobTitle === 'string' ? body.jobTitle.trim() : undefined;
  return { firstName, lastName, jobTitle, email: staff.email };
}

export async function GET(request: NextRequest) {
  return withTenant(request, async (ctx) => {
    if (!canSetup(ctx.staff.role)) {
      return NextResponse.json({ error: 'Not authorized.' }, { status: 403 });
    }
    const status = await ctx.run((tx) => withFirstRunSelf(tx, ctx.organizationId, ctx.staff));
    return NextResponse.json(status, { headers: NO_STORE });
  });
}

export async function POST(request: NextRequest) {
  return withTenant(request, async (ctx) => {
    if (!canSetup(ctx.staff.role)) {
      return NextResponse.json({ error: 'Not authorized.' }, { status: 403 });
    }
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const step = typeof body.step === 'string' ? body.step : '';
    const userId = ctx.staff.id;

    try {
      const status = await ctx.run(async (tx) => {
        if (step === 'entity') {
          await applyEntityStep(tx, ctx.organizationId, userId, {
            legalName: typeof body.legalName === 'string' ? body.legalName : undefined,
            kraPin: typeof body.kraPin === 'string' ? body.kraPin : undefined,
          });
        } else if (step === 'leaveTypes') {
          await applyLeaveTypesStep(tx, ctx.organizationId, userId);
        } else if (step === 'payCalendar') {
          const cutoff = Number(body.payrollCutoffDay);
          await applyPayCalendarStep(
            tx,
            ctx.organizationId,
            userId,
            Number.isFinite(cutoff) ? cutoff : 25,
          );
        } else if (step === 'staff') {
          await applyStaffStep(tx, ctx.organizationId, userId, staffSelfFields(ctx.staff, body));
        } else if (step === 'all') {
          await applyAllFirstRunSteps(tx, ctx.organizationId, userId, {
            legalName: typeof body.legalName === 'string' ? body.legalName : undefined,
            kraPin: typeof body.kraPin === 'string' ? body.kraPin : undefined,
            payrollCutoffDay: Number(body.payrollCutoffDay) || 25,
            ...staffSelfFields(ctx.staff, body),
          });
        } else {
          throw Object.assign(new Error('Unknown setup step.'), { status: 400 });
        }
        return withFirstRunSelf(tx, ctx.organizationId, ctx.staff);
      });

      await ctx.audit({
        action: 'org.first_run',
        entityType: 'Organization',
        entityId: ctx.organizationId,
        route: 'POST /api/setup/first-run',
        metadata: { step },
      });

      return NextResponse.json(status, { headers: NO_STORE });
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 400) {
        return NextResponse.json(
          { error: error instanceof Error ? error.message : 'Invalid setup step.' },
          { status: 400 },
        );
      }
      throw error;
    }
  });
}
