/**
 * Marketplace Monetizado — Revenue Share Service
 * skill_registry vive no DB externo; meta/purchases/reviews/payouts vivem no Cloud.
 */
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { rpcCall } from '@/lib/supabaseExtended';

export interface MarketplaceSkill {
  id: string;
  name: string;
  slug: string;
  description: string;
  version: string;
  author: string;
  category: string;
  tags: string[];
  // Marketplace meta (overlay)
  price_cents: number;
  pricing_model: 'free' | 'one_time' | 'subscription';
  creator_id: string | null;
  /**
   * Etapa 185: `null` significa "sem metadata" — o percentual efetivo é o default
   * da coluna `skill_marketplace_meta.creator_payout_pct` (70), aplicado pelo
   * banco no `purchase_skill`. Repetir o 70 aqui fazia o front continuar exibindo
   * 70 mesmo se o default do banco mudasse.
   */
  creator_payout_pct: number | null;
  verified: boolean;
  avg_rating: number;
  review_count: number;
  install_count: number;
}

export interface SkillReview {
  id: string;
  skill_id: string;
  reviewer_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

export interface SkillPurchase {
  id: string;
  skill_id: string;
  buyer_id: string;
  creator_id: string;
  amount_cents: number;
  creator_payout_cents: number;
  platform_fee_cents: number;
  status: string;
  payment_provider: string;
  created_at: string;
}

export interface CreatorEarnings {
  total_sales: number;
  total_revenue_cents: number;
  total_payout_cents: number;
  total_fees_cents: number;
}

export interface ListSkillsFilters {
  category?: string;
  search?: string;
  pricing?: 'all' | 'free' | 'paid';
  minRating?: number;
  sort?: 'popular' | 'newest' | 'top_rated';
  limit?: number;
}

interface SkillRow {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  version?: string | null;
  author?: string | null;
  category?: string | null;
  tags?: string[] | null;
  install_count?: number | null;
}

interface SkillMetaRow {
  skill_id: string;
  price_cents?: number | null;
  pricing_model?: 'free' | 'one_time' | 'subscription' | null;
  creator_id?: string | null;
  creator_payout_pct?: number | null;
  verified?: boolean | null;
  avg_rating?: number | string | null;
  review_count?: number | null;
  install_count?: number | null;
}

function mergeMeta(skill: SkillRow, meta: SkillMetaRow | undefined): MarketplaceSkill {
  return {
    id: skill.id,
    name: skill.name,
    slug: skill.slug,
    description: skill.description ?? '',
    version: skill.version ?? '1.0.0',
    author: skill.author ?? 'Anônimo',
    category: skill.category ?? 'tools',
    tags: skill.tags ?? [],
    price_cents: meta?.price_cents ?? 0,
    pricing_model: meta?.pricing_model ?? 'free',
    creator_id: meta?.creator_id ?? null,
    creator_payout_pct: meta?.creator_payout_pct ?? null,
    verified: meta?.verified ?? false,
    avg_rating: Number(meta?.avg_rating ?? 0),
    review_count: meta?.review_count ?? 0,
    install_count: meta?.install_count ?? skill.install_count ?? 0,
  };
}

export async function listSkills(filters: ListSkillsFilters = {}): Promise<MarketplaceSkill[]> {
  const {
    category,
    search,
    pricing = 'all',
    minRating = 0,
    sort = 'popular',
    limit = 60,
  } = filters;

  let q = supabaseExternal.from('skill_registry').select('*').eq('is_public', true).limit(limit);
  if (category && category !== 'all') q = q.eq('category', category);
  if (search) q = q.ilike('name', `%${search}%`);
  if (sort === 'newest') q = q.order('created_at', { ascending: false });
  else q = q.order('install_count', { ascending: false });

  const { data: skills, error } = await q;
  if (error) throw error;
  const ids = (skills ?? []).map((s) => s.id);
  if (ids.length === 0) return [];

  const { data: metas, error: metaError } = await supabaseExternal
    .from('skill_marketplace_meta')
    .select('*')
    .in('skill_id', ids);
  // Sem o meta o preço cairia em 0 e skill paga apareceria como grátis.
  if (metaError) throw new Error(metaError.message);
  const byId = new Map<string, SkillMetaRow>(
    ((metas ?? []) as unknown as SkillMetaRow[]).map((m) => [m.skill_id, m]),
  );

  let merged = ((skills ?? []) as unknown as SkillRow[]).map((s) => mergeMeta(s, byId.get(s.id)));
  if (pricing === 'free') merged = merged.filter((s) => s.price_cents === 0);
  if (pricing === 'paid') merged = merged.filter((s) => s.price_cents > 0);
  if (minRating > 0) merged = merged.filter((s) => s.avg_rating >= minRating);
  if (sort === 'top_rated') merged.sort((a, b) => b.avg_rating - a.avg_rating);
  return merged;
}

export async function getSkill(skillId: string): Promise<MarketplaceSkill | null> {
  const { data: skill, error } = await supabaseExternal
    .from('skill_registry')
    .select('*')
    .eq('id', skillId)
    .maybeSingle();
  if (error) throw error;
  if (!skill) return null;
  const { data: meta, error: metaError } = await supabaseExternal
    .from('skill_marketplace_meta')
    .select('*')
    .eq('skill_id', skillId)
    .maybeSingle();
  if (metaError) throw new Error(metaError.message);
  return mergeMeta(skill as unknown as SkillRow, meta as unknown as SkillMetaRow);
}

export async function purchaseSkill(
  skillId: string,
): Promise<{ purchase_id: string; amount_cents: number }> {
  const { data, error } = await rpcCall('purchase_skill', { p_skill_id: skillId });
  if (error) throw new Error(error.message);
  return data as { purchase_id: string; amount_cents: number };
}

export async function listReviews(skillId: string): Promise<SkillReview[]> {
  const { data, error } = await supabaseExternal
    .from('skill_reviews')
    .select('*')
    .eq('skill_id', skillId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as SkillReview[];
}

export async function submitReview(
  skillId: string,
  rating: number,
  comment: string,
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Login necessário');
  const { error } = await supabaseExternal
    .from('skill_reviews')
    .upsert(
      { skill_id: skillId, reviewer_id: user.id, rating, comment: comment || null },
      { onConflict: 'skill_id,reviewer_id' },
    );
  if (error) throw new Error(error.message);
}

export async function getMyPurchases(): Promise<SkillPurchase[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabaseExternal
    .from('skill_purchases')
    .select('*')
    .eq('buyer_id', user.id)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as SkillPurchase[];
}

export async function getCreatorEarnings(): Promise<CreatorEarnings> {
  const { data, error } = await rpcCall('get_creator_earnings', {});
  if (error) throw new Error(error.message);
  return (
    (data as unknown as CreatorEarnings) ?? {
      total_sales: 0,
      total_revenue_cents: 0,
      total_payout_cents: 0,
      total_fees_cents: 0,
    }
  );
}

export async function getCreatorSales(): Promise<SkillPurchase[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabaseExternal
    .from('skill_purchases')
    .select('*')
    .eq('creator_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as SkillPurchase[];
}

export async function upsertSkillMeta(input: {
  skill_id: string;
  price_cents: number;
  pricing_model: 'free' | 'one_time' | 'subscription';
}): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Login necessário');
  const { error } = await supabaseExternal
    .from('skill_marketplace_meta')
    .upsert({ ...input, creator_id: user.id }, { onConflict: 'skill_id' });
  if (error) throw new Error(error.message);
}

export function formatPrice(cents: number): string {
  if (cents === 0) return 'Grátis';
  return `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
}
