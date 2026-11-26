import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { parseStaffSession } from '@/lib/auth-session';
import {
  canApproveStaffLeave,
  canViewCompanyTasks,
  canViewTeamLeaveQueue,
} from '@/lib/staff-permissions';
import { resolveMembershipWithLoginScope } from '@/lib/org-membership';
import type { StaffUserType } from '@/types/dashboard';

const COOKIE = 'staff_session';
const STAFF_SESSION_CACHE_TTL_MS = 15_000;
const STAFF_SESSION_CACHE_MAX = 100;

type CachedStaffUser = { user: StaffUser; expiresAt: number };
const staffSessionCache = new Map<string, CachedStaffUser>();

export type StaffUser = {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'staff' | 'viewer';
  staffUserType: StaffUserType;
  mfaEnabled: boolean;
  currentOrgId: string;
};

function readStaffSessionCache(raw: string): StaffUser | null {
  const hit = staffSessionCache.get(raw);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    staffSessionCache.delete(raw);
    return null;
  }
  return hit.user;
}

function writeStaffSessionCache(raw: string, user: StaffUser): void {
  if (staffSessionCache.size >= STAFF_SESSION_CACHE_MAX) {
    const first = staffSessionCache.keys().next().value;
    if (first) staffSessionCache.delete(first);
  }
  staffSessionCache.set(raw, { user, expiresAt: Date.now() + STAFF_SESSION_CACHE_TTL_MS });
}

export async function requireStaffUser(request: NextRequest): Promise<StaffUser | null> {
  const raw = request.cookies.get(COOKIE)?.value;
  if (!raw || !process.env.DATABASE_URL) return null;
  const cached = readStaffSessionCache(raw);
  if (cached) return cached;

  const parsed = parseStaffSession(raw);
  let user = null as Awaited<ReturnType<typeof prisma.user.findUnique>> | null;
  if (parsed.userId) {
    user = await prisma.user.findUnique({ where: { id: parsed.userId } });
  }
  if (!user && parsed.email) {
    user = await prisma.user.findUnique({ where: { email: parsed.email.toLowerCase() } });
  }
  if (!user?.isActive) return null;

  // One membership lookup — previously resolveStaffSessionOrgId + a second
  // resolveMembershipWithLoginScope each opened their own RLS transaction.
  const membership =
    (parsed.currentOrgId
      ? await resolveMembershipWithLoginScope(user.id, parsed.currentOrgId)
      : null) ?? (await resolveMembershipWithLoginScope(user.id));
  if (!membership) return null;

  const staffUser: StaffUser = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: (membership.role ?? user.role) as StaffUser['role'],
    staffUserType: user.staffUserType as StaffUserType,
    mfaEnabled: Boolean((user as { mfaEnabled?: boolean }).mfaEnabled),
    currentOrgId: membership.organizationId,
  };
  writeStaffSessionCache(raw, staffUser);
  return staffUser;
}

export function isAdmin(u: StaffUser | null): boolean {
  return u?.role === 'admin';
}

/** Approve/reject internal staff leave (admin or business_manager). */
export function canApproveStaffLeaveRequests(u: StaffUser | null): boolean {
  if (!u) return false;
  return canApproveStaffLeave(u.role, u.staffUserType);
}

/** List team-wide leave applications (pending queue). */
export function canAccessTeamLeaveScope(u: StaffUser | null): boolean {
  if (!u) return false;
  return canViewTeamLeaveQueue(u.role, u.staffUserType);
}

/** Company-wide personal task list (admin, business manager, director). */
export function canAccessCompanyTasks(u: StaffUser | null): boolean {
  if (!u) return false;
  return canViewCompanyTasks(u.role, u.staffUserType);
}
