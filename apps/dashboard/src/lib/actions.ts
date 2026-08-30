'use server';

import { revalidatePath } from 'next/cache';
import { hasPermission } from '@peek/core';
import {
  archiveProduct,
  createAvailabilityBlock,
  createProduct,
  deactivateRatePlan,
  deleteAvailabilityBlock,
  deleteAvailabilityRule,
  getRepository,
  upsertAddOn,
  upsertAvailabilityRule,
  upsertCategory,
  upsertFee,
  upsertPolicy,
  updateProduct,
  upsertPricingSchedule,
  upsertRatePlan,
  upsertTaxRate,
} from '@peek/data';
import type {
  AddOnDraft,
  AvailabilityRuleDraft,
  MutationContext,
  MutationResult,
  PolicyDraft,
  ProductDraft,
  RatePlanDraft,
} from '@peek/data';
import { getSession } from './session';

/**
 * Configuration server actions.
 *
 * Every one follows the same three steps: resolve who is acting, check they are
 * allowed to, then hand the validated shape to the mutation layer. The
 * permission check lives here rather than in the mutation because the mutation
 * layer is also driven by the agent runtime and by API keys, which carry their
 * own authorization — pushing the check down would either duplicate it or make
 * the mutation refuse the very callers it exists for.
 *
 * Actions return `MutationResult` rather than throwing so a form can render a
 * field-level error without an error boundary swallowing the page.
 */

async function actorContext(required: string): Promise<
  { ok: true; ctx: MutationContext } | { ok: false; result: MutationResult<never> }
> {
  const session = await getSession();
  if (!hasPermission(session.permissions, required)) {
    return {
      ok: false,
      result: {
        ok: false,
        error: `Your role (${session.role.name}) cannot change this. Ask an administrator.`,
      },
    };
  }
  return {
    ok: true,
    ctx: {
      actorId: session.user.id,
      actorName: session.user.name,
      actorType: 'user',
      now: new Date().toISOString(),
    },
  };
}

/**
 * Configuration touches more screens than it lives on: a renamed product shows
 * on the calendar, the manifest and the storefront. Rather than enumerate that
 * per action — and get it wrong the first time somebody adds a screen — revalidate
 * the layout root and let Next re-render what is actually cached.
 */
function revalidateAll(): void {
  revalidatePath('/', 'layout');
}

/* ------------------------------------------------------------------ *
 * Products
 * ------------------------------------------------------------------ */

export async function saveProductAction(
  productId: string | null,
  draft: ProductDraft,
): Promise<MutationResult<{ id: string; slug: string }>> {
  const actor = await actorContext('catalog:edit');
  if (!actor.ok) return actor.result;

  const repo = getRepository();
  const result = productId
    ? updateProduct(repo, productId, draft, actor.ctx)
    : createProduct(repo, draft, actor.ctx);

  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id, slug: result.data!.slug } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function archiveProductAction(
  productId: string,
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('catalog:edit');
  if (!actor.ok) return actor.result;

  const result = archiveProduct(getRepository(), productId, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

/* ------------------------------------------------------------------ *
 * Rate plans
 * ------------------------------------------------------------------ */

export async function saveRatePlanAction(
  productId: string,
  draft: RatePlanDraft & { id?: string },
  confirmed = false,
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('catalog:edit');
  if (!actor.ok) return actor.result;

  const result = upsertRatePlan(getRepository(), productId, draft, actor.ctx, { confirmed });
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function deactivateRatePlanAction(
  ratePlanId: string,
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('catalog:edit');
  if (!actor.ok) return actor.result;

  const result = deactivateRatePlan(getRepository(), ratePlanId, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

/* ------------------------------------------------------------------ *
 * Add-ons and categories
 * ------------------------------------------------------------------ */

export async function saveAddOnAction(
  draft: AddOnDraft & { id?: string },
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('catalog:edit');
  if (!actor.ok) return actor.result;

  const result = upsertAddOn(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function saveCategoryAction(draft: {
  id?: string;
  name: string;
  description?: string;
}): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('catalog:edit');
  if (!actor.ok) return actor.result;

  const result = upsertCategory(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

/* ------------------------------------------------------------------ *
 * Availability
 * ------------------------------------------------------------------ */

export async function saveAvailabilityRuleAction(
  draft: AvailabilityRuleDraft & { id?: string },
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('availability:edit');
  if (!actor.ok) return actor.result;

  const result = upsertAvailabilityRule(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function deleteAvailabilityRuleAction(
  ruleId: string,
): Promise<MutationResult<{ id: string; keptSessions: number }>> {
  const actor = await actorContext('availability:edit');
  if (!actor.ok) return actor.result;

  const result = deleteAvailabilityRule(getRepository(), ruleId, actor.ctx);
  if (result.ok) revalidateAll();
  return result;
}

export async function saveAvailabilityBlockAction(draft: {
  productId?: string;
  locationId?: string;
  resourceIds: string[];
  startAt: string;
  endAt: string;
  reason: string;
}): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('availability:edit');
  if (!actor.ok) return actor.result;

  const result = createAvailabilityBlock(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function deleteAvailabilityBlockAction(
  blockId: string,
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('availability:edit');
  if (!actor.ok) return actor.result;

  const result = deleteAvailabilityBlock(getRepository(), blockId, actor.ctx);
  if (result.ok) revalidateAll();
  return result;
}

/* ------------------------------------------------------------------ *
 * Policies, taxes, fees
 * ------------------------------------------------------------------ */

export async function savePolicyAction(
  draft: PolicyDraft & { id?: string },
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('settings:edit');
  if (!actor.ok) return actor.result;

  const result = upsertPolicy(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function saveTaxAction(draft: {
  id?: string;
  name: string;
  rateBps: number;
  inclusive: boolean;
  appliesTo: ('base' | 'addons' | 'fees' | 'deposits')[];
  locationIds: string[];
  active: boolean;
}): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('settings:edit');
  if (!actor.ok) return actor.result;

  const result = upsertTaxRate(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function saveFeeAction(draft: {
  id?: string;
  name: string;
  description?: string;
  kind:
    | 'service'
    | 'damage_waiver'
    | 'cleaning'
    | 'delivery'
    | 'late_return'
    | 'fuel'
    | 'processing'
    | 'custom';
  calculation: 'flat' | 'percent' | 'per_participant' | 'per_unit_per_day';
  value: number;
  payer: 'guest' | 'operator';
  taxable: boolean;
  productIds: string[];
  optional: boolean;
  active: boolean;
}): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('settings:edit');
  if (!actor.ok) return actor.result;

  const result = upsertFee(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

/* ------------------------------------------------------------------ *
 * Pricing schedules
 * ------------------------------------------------------------------ */

export async function savePricingScheduleAction(draft: {
  id?: string;
  name: string;
  description?: string;
  productIds: string[];
  rules: Parameters<typeof upsertPricingSchedule>[1]['rules'];
  priority: number;
  active: boolean;
}): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('pricing:edit');
  if (!actor.ok) return actor.result;

  const result = upsertPricingSchedule(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}
