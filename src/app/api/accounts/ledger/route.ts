import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { withAccountsTenant } from '@/lib/accounts-tenant-api';
import { ensureDefaultChartOfAccounts } from '@/lib/accounting/post-journal';
import { roundKes } from '@/lib/money';

export const dynamic = 'force-dynamic';

function round2(n: number): number {
  return roundKes(n);
}

export async function GET(request: NextRequest) {
  return withAccountsTenant(request, async (ctx) => {
    const tab = request.nextUrl.searchParams.get('tab') ?? 'accounts';
    const fromRaw = request.nextUrl.searchParams.get('from');
    const toRaw = request.nextUrl.searchParams.get('to');
    const from = fromRaw ? new Date(`${fromRaw}T00:00:00.000Z`) : null;
    const to = toRaw ? new Date(`${toRaw}T23:59:59.999Z`) : null;
    const dateFilter =
      from && !Number.isNaN(from.getTime())
        ? {
            date: {
              gte: from,
              ...(to && !Number.isNaN(to.getTime()) ? { lte: to } : {}),
            },
          }
        : {};

    if (tab === 'journals') {
      const lines = await ctx.run((tx) =>
        tx.generalLedgerEntry.findMany({
          where: { ...ctx.where(), ...dateFilter },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          take: 500,
          select: {
            id: true,
            transactionId: true,
            date: true,
            description: true,
            debit: true,
            credit: true,
            reference: true,
            sourceType: true,
            sourceId: true,
            account: { select: { code: true, name: true } },
          },
        }),
      );
      return NextResponse.json({
        lines: lines.map((line) => ({
          id: line.id,
          transactionId: line.transactionId,
          date: line.date.toISOString().slice(0, 10),
          accountCode: line.account.code,
          accountName: line.account.name,
          description: line.description,
          debit: Number(line.debit),
          credit: Number(line.credit),
          reference: line.reference,
          sourceType: line.sourceType,
          sourceId: line.sourceId,
        })),
      });
    }

    if (tab === 'trial-balance') {
      const grouped = await ctx.run(async (tx) => {
        await ensureDefaultChartOfAccounts(tx, ctx.organizationId);
        return tx.generalLedgerEntry.groupBy({
          by: ['accountId'],
          where: { ...ctx.where(), ...dateFilter },
          _sum: { debit: true, credit: true },
        });
      });
      const accounts = await ctx.run((tx) =>
        tx.chartOfAccount.findMany({
          where: ctx.where(),
          orderBy: { code: 'asc' },
          select: { id: true, code: true, name: true, category: true },
        }),
      );
      const byId = new Map(grouped.map((row) => [row.accountId, row]));
      const rows = accounts
        .map((account) => {
          const sums = byId.get(account.id);
          const debit = Number(sums?._sum.debit ?? 0);
          const credit = Number(sums?._sum.credit ?? 0);
          return {
            accountId: account.id,
            code: account.code,
            name: account.name,
            category: account.category,
            debit: round2(debit),
            credit: round2(credit),
            balance: round2(debit - credit),
          };
        })
        .filter((row) => row.debit !== 0 || row.credit !== 0);
      const totalDebit = round2(rows.reduce((s, r) => s + r.debit, 0));
      const totalCredit = round2(rows.reduce((s, r) => s + r.credit, 0));
      return NextResponse.json({
        rows,
        totalDebit,
        totalCredit,
        difference: round2(totalDebit - totalCredit),
      });
    }

    const accounts = await ctx.run(async (tx) => {
      await ensureDefaultChartOfAccounts(tx, ctx.organizationId);
      return tx.chartOfAccount.findMany({
        where: ctx.where(),
        orderBy: { code: 'asc' },
        select: {
          id: true,
          code: true,
          name: true,
          category: true,
          isActive: true,
          isSystem: true,
          currency: true,
        },
      });
    });
    return NextResponse.json({ accounts });
  });
}

export async function POST(request: NextRequest) {
  return withAccountsTenant(request, async (ctx) => {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const category = body.category;
    if (!code || !name) {
      return NextResponse.json({ error: 'Code and name are required.' }, { status: 400 });
    }
    if (
      category !== 'asset' &&
      category !== 'liability' &&
      category !== 'equity' &&
      category !== 'revenue' &&
      category !== 'expense'
    ) {
      return NextResponse.json({ error: 'Valid category is required.' }, { status: 400 });
    }

    try {
      const account = await ctx.run(async (tx) => {
        await ensureDefaultChartOfAccounts(tx, ctx.organizationId);
        return tx.chartOfAccount.create({
          data: {
            organizationId: ctx.organizationId,
            code,
            name,
            category,
            isSystem: false,
            isActive: true,
            currency: 'KES',
          },
          select: { id: true, code: true, name: true, category: true, isActive: true, isSystem: true },
        });
      });
      await ctx.audit({
        action: 'accounts.coa.created',
        entityType: 'ChartOfAccount',
        entityId: account.id,
        route: 'POST /api/accounts/ledger',
        metadata: { code },
      });
      return NextResponse.json(account, { status: 201 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return NextResponse.json({ error: 'That account code already exists in this organisation.' }, { status: 409 });
      }
      throw error;
    }
  });
}

export async function PATCH(request: NextRequest) {
  return withAccountsTenant(request, async (ctx) => {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const id = typeof body.id === 'string' ? body.id : '';
    if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 });

    const existing = await ctx.run((tx) =>
      tx.chartOfAccount.findFirst({ where: ctx.where({ id }), select: { id: true, isSystem: true } }),
    );
    if (!existing) return NextResponse.json({ error: 'Account not found.' }, { status: 404 });

    const data: Prisma.ChartOfAccountUpdateInput = {};
    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim();
    if (typeof body.isActive === 'boolean') data.isActive = body.isActive;
    if (!existing.isSystem && typeof body.code === 'string' && body.code.trim()) data.code = body.code.trim();

    const account = await ctx.run((tx) =>
      tx.chartOfAccount.update({
        where: { id },
        data,
        select: { id: true, code: true, name: true, category: true, isActive: true, isSystem: true },
      }),
    );
    return NextResponse.json(account);
  });
}
