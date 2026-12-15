/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — Validate Access (IP + Geo)
 * ═══════════════════════════════════════════════════════════════
 * Checks whether the caller's IP and country are allowed for a
 * given workspace. Returns { allowed, reason }.
 *
 * Uses Cloudflare / standard headers:
 *   - cf-connecting-ip, x-forwarded-for, x-real-ip
 *   - cf-ipcountry, x-vercel-ip-country
 *
 * Logs blocked attempts to access_blocked_log.
 *
 * NOTE: This is a "best-effort" check intended for app-level
 * defence-in-depth — production deployments should also enforce
 * IP/Geo rules at the edge/CDN/WAF layer.
 * ═══════════════════════════════════════════════════════════════
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { z } from '../_shared/mod.ts';

import { getCorsHeaders } from '../_shared/cors.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  authenticateRequest,
  validateWorkspaceMembership,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
// Etapa 014 do docs/qa/04-PLANO.md, item 2: `user_id` SAIU do schema de proposito.
// A function gravava em `access_blocked_log` com service_role o `user_id` que o
// chamador mandasse — qualquer anonimo escrevia linha de bloqueio atribuida a
// qualquer usuario de qualquer workspace, e o relatorio da tela
// (`src/services/accessControlService.ts:118-125`) virava falsificavel. Agora a
// identidade vem do JWT, nao do corpo.
const ValidateAccessBodySchema = z
  .object({
    workspace_id: z.string().uuid().nullable().optional(),
  })
  .passthrough();

function extractIp(req: Request): string | null {
  const h = req.headers;
  return (
    h.get('cf-connecting-ip') ||
    h.get('x-real-ip') ||
    (h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null)
  );
}

function extractCountry(req: Request): string | null {
  const h = req.headers;
  const c = h.get('cf-ipcountry') || h.get('x-vercel-ip-country') || h.get('x-country-code');
  return c ? c.toUpperCase() : null;
}

/** Naive CIDR match (IPv4) — supports `1.2.3.4` and `1.2.3.0/24`. */
function ipMatches(ip: string, rule: string): boolean {
  if (!ip || !rule) return false;
  if (!rule.includes('/')) return ip === rule;
  const [base, bitsStr] = rule.split('/');
  const bits = parseInt(bitsStr, 10);
  if (Number.isNaN(bits) || bits < 0 || bits > 32) return false;
  const toInt = (s: string) =>
    s.split('.').reduce((acc, p) => (acc << 8) | (parseInt(p, 10) & 0xff), 0) >>> 0;
  const ipInt = toInt(ip);
  const baseInt = toInt(base);
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

serve(
  handlerComTelemetria('validate-access', async (req) => {
    const corsHeaders = getCorsHeaders(req);
    const identifier = getRateLimitIdentifier(req);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.standard);
    if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);
    if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

    // Etapa 014: sem identidade, esta function (a) deixava escrever log de bloqueio em
    // nome de terceiro, (b) servia de oraculo sobre quais workspaces tem regra de IP ou
    // pais configurada, e (c) respondia `allowed: true` por omissao. Chamador unico:
    // `src/services/accessControlService.ts:129-134`.
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;

    try {
      const rawBody = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
      const parsedBody = ValidateAccessBodySchema.safeParse(rawBody);
      if (!parsedBody.success) {
        return new Response(
          JSON.stringify({
            error: 'Payload inválido',
            details: parsedBody.error.flatten().fieldErrors,
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const workspaceId: string | null = parsedBody.data.workspace_id ?? null;
      const userId: string = auth.user.id;

      const ip = extractIp(req);
      const country = extractCountry(req);

      const supabase = createClient(
        requireEnv('SUPABASE_URL'),
        requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
      );

      // Etapa 014, item 2: `workspace_id` continua vindo do corpo (o chamador tem varios),
      // mas agora so passa se o usuario for membro dele. Sem isso, o uuid do workspace
      // seguiria funcionando como credencial para o oraculo de configuracao.
      if (workspaceId) {
        const isMember = await validateWorkspaceMembership(supabase, userId, workspaceId);
        if (!isMember) {
          return new Response(JSON.stringify({ error: 'Forbidden' }), {
            status: 403,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      // Sem contexto de workspace, apenas sinaliza o que foi detectado.
      // Etapa 014, item 3: o default `allowed: true` fica como esta, de proposito. O
      // frontend chama esta function em fluxos onde o workspace ainda nao foi resolvido,
      // e trocar o default trancaria usuario legitimo. Negar por omissao e uma decisao de
      // produto — anotada como etapa propria no relatorio de progresso, nao mudada aqui.
      if (!workspaceId) {
        return new Response(
          JSON.stringify({ allowed: true, ip, country, reason: 'no workspace context' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // ── 1. IP whitelist check ────────────────────────────────────
      const { data: ipRules } = await supabase
        .from('ip_whitelist')
        .select('ip_address')
        .eq('workspace_id', workspaceId)
        .eq('is_active', true);

      const hasIpRules = (ipRules?.length ?? 0) > 0;
      if (hasIpRules) {
        const allowed = ip
          ? ipRules!.some((r: { ip_address: string }) => ipMatches(ip, r.ip_address))
          : false;
        if (!allowed) {
          await supabase.from('access_blocked_log').insert({
            workspace_id: workspaceId,
            user_id: userId,
            ip_address: ip,
            country_code: country,
            reason: 'ip_not_whitelisted',
            user_agent: req.headers.get('user-agent'),
          });
          return new Response(
            JSON.stringify({ allowed: false, reason: 'ip_not_whitelisted', ip, country }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
      }

      // ── 2. Geo check ─────────────────────────────────────────────
      const { data: geoRules } = await supabase
        .from('geo_allowed_countries')
        .select('country_code')
        .eq('workspace_id', workspaceId);

      const hasGeoRules = (geoRules?.length ?? 0) > 0;
      if (hasGeoRules) {
        const allowed = country
          ? geoRules!.some(
              (g: { country_code: string }) => g.country_code.toUpperCase() === country,
            )
          : false;
        if (!allowed) {
          await supabase.from('access_blocked_log').insert({
            workspace_id: workspaceId,
            user_id: userId,
            ip_address: ip,
            country_code: country,
            reason: 'country_not_allowed',
            user_agent: req.headers.get('user-agent'),
          });
          return new Response(
            JSON.stringify({ allowed: false, reason: 'country_not_allowed', ip, country }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
      }

      return new Response(JSON.stringify({ allowed: true, ip, country }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (e) {
      console.error('validate-access error', e);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }),
);
