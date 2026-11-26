import { NextRequest, NextResponse } from 'next/server';
import {
  applyAllFirstRunSteps,
  applyEntityStep,
  applyLeaveTypesStep,
  applyPayCalendarStep,
  applyStaffStep,
  readFirstRunStatus,
} from '@/lib/org-setup/apply-first-run';
import { withTenant } from '@/lib/tenant-api';

export const dynamic = 'force-dynamic';

function canSetup(role: string): boolean {
  return role === 'admin' || role === 'staff';
}

export async function GET(request: NextRequest) {
  return withTenant(request, async (ctx) => {
    if (!canSetup(ctx.staff.role)) {
      return NextResponse.json({ error: 'Not authorized.' }, { status: 403 });
    }
    const status = await ctx.run((tx) => readFirstRunStatus(tx, ctx.organizationId));
    return NextResponse.json(status);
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
      const status = await ctx.run((tx) => {
        if (step === 'entity') {
          return applyEntityStep(tx, ctx.organizationId, userId, {
            legalName: typeof body.legalName === 'string' ? body.legalName : undefined,
            kraPin: typeof body.kraPin === 'string' ? body.kraPin : undefined,
          });
        }
        if (step === 'leaveTypes') {
          return applyLeaveTypesStep(tx, ctx.organizationId, userId);
        }
        if (step === 'payCalendar') {
          const cutoff = Number(body.payrollCutoffDay);
          return applyPayCalendarStep(
            tx,
            ctx.organizationId,
            userId,
            Number.isFinite(cutoff) ? cutoff : 25,
          );
        }
        if (step === 'staff') {
          return applyStaffStep(tx, ctx.organizationId, userId);
        }
        if (step === 'all') {
          return applyAllFirstRunSteps(tx, ctx.organizationId, userId, {
            legalName: typeof body.legalName === 'string' ? body.legalName : undefined,
            kraPin: typeof body.kraPin === 'string' ? body.kraPin : undefined,
            payrollCutoffDay: Number(body.payrollCutoffDay) || 25,
          });
        }
        throw Object.assign(new Error('Unknown setup step.'), { status: 400 });
      });

      await ctx.audit({
        action: 'org.first_run',
        entityType: 'Organization',
        entityId: ctx.organizationId,
        route: 'POST /api/setup/first-run',
        metadata: { step },
      });

      return NextResponse.json(status);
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
