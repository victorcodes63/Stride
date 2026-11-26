import { MODULE_KEYS, type ModuleKey } from '@/lib/module-registry';
import { foundationalModulesOnly } from '@/lib/modules';

/**
 * Sidebar defaults before bootstrap returns.
 * Matches public packaging: HR & Payroll + Finance on; add-ons off (no ATS flash).
 */
const foundational = foundationalModulesOnly();

export const BOOTSTRAP_PENDING_MODULES: Record<ModuleKey, boolean> = Object.fromEntries(
  MODULE_KEYS.map((key) => [key, foundational[key] === true]),
) as Record<ModuleKey, boolean>;
