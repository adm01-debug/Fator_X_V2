/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — Geo Code
 * ═══════════════════════════════════════════════════════════════
 * Geocodificação de endereços (forward) e coordenadas (reverse).
 *
 *   POST /geo-code  { action: "geocode", address: "Rua X, 100 – SP" }
 *                   { action: "reverse", latitude: -23.5, longitude: -46.6 }
 *                   { action: "health" }
 *
 * Providers: Mapbox (primário, MAPBOX_ACCESS_TOKEN) com fallback para
 * Google Maps (GOOGLE_MAPS_API_KEY). Resposta normalizada:
 *   { ok, provider, data?: { latitude, longitude, formatted_address,
 *     place_name?, country?, state?, city?, postal_code? } }
 * Autenticacao feita AQUI, nao no gateway: o deploy passa --no-verify-jwt para
 * as 89 functions (scripts/deploy-edge-functions.sh), entao verify_jwt=true no
 * manifesto nao barra nada. Origens aceitas: X-API-Key ativa (cujo workspace
 * vem da propria chave), ou JWT de usuario. Nao ha origem anonima.
 * ═══════════════════════════════════════════════════════════════
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { z } from '../_shared/mod.ts';
import {
  authenticateRequest,
  checkRateLimit,
  createAdminClient,
  createRateLimitResponse,
  getCorsHeaders,
  getRateLimitIdentifier,
  handleCorsPreflight,
  RATE_LIMITS,
  validateApiKey,
  validateWorkspaceMembership,
} from '../_shared/mod.ts';
import { mapboxGeocode, mapboxReverse, googleGeocode, googleReverse } from './geo.ts';
import type { GeoResult } from './geo.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

const SCHEMA = z
  .object({
    action: z.enum(['geocode', 'reverse', 'health']),
    address: z.string().min(3).max(300).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    workspace_id: z.string().uuid().optional(),
  })
  .strict();
serve(
  handlerComTelemetria('geo-code', async (req) => {
    const corsHeaders = getCorsHeaders(req);
    const jsonHeaders = { ...corsHeaders, 'Content-Type': 'application/json' };
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    // Etapa 203: geocodificacao custa por chamada e nao tinha teto nenhum.
    const rateCheck = checkRateLimit(getRateLimitIdentifier(req), RATE_LIMITS.standard);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, jsonHeaders);

    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'method not allowed' }), {
        status: 405,
        headers: jsonHeaders,
      });
    }

    // Auth em cascata: X-API-Key → JWT de usuário → membro do workspace.
    // Etapa 028 do `docs/qa/04-PLANO.md`: o terceiro nivel estava prometido no
    // comentario e nao existia no codigo — o `workspace_id` era aceito no payload e
    // nunca conferido. Agora todo chamador resolve um workspace antes de geocodificar.
    const claims = await validateApiKey(req);
    let userId: string | null = null;
    let callerWorkspaceId: string | null = claims.valid ? claims.workspaceId : null;

    if (!claims.valid) {
      const auth = await authenticateRequest(req, { requireWorkspace: true });
      if (auth.error) {
        // 401 do helper = sem token valido; 403 = logado mas sem workspace.
        return auth.error;
      }
      userId = auth.user?.id ?? null;
      callerWorkspaceId = auth.workspaceId;
    }

    if (!callerWorkspaceId) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: jsonHeaders,
      });
    }
    try {
      const body = await req.json().catch(() => null);
      const parsed = SCHEMA.safeParse(body);
      if (!parsed.success) {
        return new Response(
          JSON.stringify({ error: 'validation error', details: parsed.error.flatten() }),
          { status: 422, headers: jsonHeaders },
        );
      }
      const { action, workspace_id: requestedWorkspaceId } = parsed.data;

      // A API key ja e um recorte de workspace: aceitar `workspace_id` diferente no
      // corpo seria deixar uma chave de um inquilino agir em nome de outro.
      if (requestedWorkspaceId && requestedWorkspaceId !== callerWorkspaceId) {
        if (claims.valid) {
          return new Response(JSON.stringify({ error: 'workspace mismatch' }), {
            status: 403,
            headers: jsonHeaders,
          });
        }
        const admin = createAdminClient();
        const ehMembro = userId
          ? await validateWorkspaceMembership(admin, userId, requestedWorkspaceId)
          : false;
        if (!ehMembro) {
          return new Response(JSON.stringify({ error: 'not a workspace member' }), {
            status: 403,
            headers: jsonHeaders,
          });
        }
      }

      if (action === 'health') {
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: jsonHeaders });
      }

      const mapboxToken = Deno.env.get('MAPBOX_ACCESS_TOKEN') ?? '';
      const googleKey = Deno.env.get('GOOGLE_MAPS_API_KEY') ?? '';
      if (!mapboxToken && !googleKey) {
        return new Response(JSON.stringify({ error: 'no maps provider configured' }), {
          status: 500,
          headers: jsonHeaders,
        });
      }
      const forward = action === 'geocode';
      const addr = parsed.data.address;
      const lat = parsed.data.latitude;
      const lng = parsed.data.longitude;
      if (forward && (!addr || addr.length < 3)) {
        return new Response(JSON.stringify({ error: 'address required' }), {
          status: 422,
          headers: jsonHeaders,
        });
      }
      if (!forward && (lat === undefined || lng === undefined)) {
        return new Response(JSON.stringify({ error: 'latitude/longitude required' }), {
          status: 422,
          headers: jsonHeaders,
        });
      }

      let result: GeoResult | null = null;
      let provider = '';

      if (mapboxToken) {
        try {
          result = forward
            ? await mapboxGeocode(addr!, mapboxToken)
            : await mapboxReverse(lat!, lng!, mapboxToken);
          provider = 'mapbox';
        } catch (e) {
          console.warn('mapbox falhou, tentando google', e instanceof Error ? e.message : e);
        }
      }
      if (!result && googleKey) {
        try {
          result = forward
            ? await googleGeocode(addr!, googleKey)
            : await googleReverse(lat!, lng!, googleKey);
          provider = 'google';
        } catch (e) {
          console.warn('google falhou', e instanceof Error ? e.message : e);
          return new Response(JSON.stringify({ error: 'geocoding failed' }), {
            status: 502,
            headers: jsonHeaders,
          });
        }
      }
      if (!result) {
        return new Response(JSON.stringify({ error: 'geocoding failed' }), {
          status: 502,
          headers: jsonHeaders,
        });
      }

      return new Response(JSON.stringify({ ok: true, provider, data: result }), {
        status: 200,
        headers: jsonHeaders,
      });
    } catch (err) {
      console.error('geo-code erro', err);
      return new Response(JSON.stringify({ error: 'internal error' }), {
        status: 500,
        headers: jsonHeaders,
      });
    }
  }),
);
