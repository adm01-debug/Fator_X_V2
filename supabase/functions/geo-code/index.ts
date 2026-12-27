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
 * Autenticacao: esta edge sobe com verify_jwt=true (supabase/deployment-manifest.json),
 * entao o gateway devolve 401 a quem nao manda `Authorization`, antes deste codigo.
 * Origens aceitas: JWT de usuario; ou, para sistema sem usuario logado, X-API-Key
 * ativa (o workspace vem da propria chave) junto de `Authorization: Bearer <chave
 * publicavel do projeto>`, que so abre o gateway. Nao ha origem anonima: quem decide
 * e a X-API-Key, conferida aqui.
 * ═══════════════════════════════════════════════════════════════
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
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
  parseBody,
} from '../_shared/mod.ts';
import { mapboxGeocode, mapboxReverse, googleGeocode, googleReverse } from './geo.ts';
import type { GeoResult } from './geo.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { GeoCodeContracts } from '../_shared/contracts.ts';

serve(handlerComTelemetria('geo-code', async (req) => {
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
    // Antes: 422 `{ error: 'validation error', details: <flatten() do zod> }`, só desta
    // edge. Agora o contrato único: 422 com { error, code, message, fields[] }.
    const { data: parsed, error: validationError } = await parseBody(req, GeoCodeContracts, {
      defaultVersion: 'v1',
    });
    if (validationError) return validationError;
    const { action, workspace_id: requestedWorkspaceId } = parsed!;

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

    const mapboxToken = Deno.env.get('MAPBOX_ACCESS_TOKEN') ?? '';
    const googleKey = Deno.env.get('GOOGLE_MAPS_API_KEY') ?? '';
    // A tela usa o health para saber se ha provedor: responder ok sem chave escondia o aviso.
    if (action === 'health') {
      const corpo =
        mapboxToken || googleKey
          ? { ok: true }
          : { ok: false, reason: 'no maps provider configured' };
      return new Response(JSON.stringify(corpo), { status: 200, headers: jsonHeaders });
    }
    if (!mapboxToken && !googleKey) {
      return new Response(JSON.stringify({ error: 'no maps provider configured' }), {
        status: 500,
        headers: jsonHeaders,
      });
    }
    const forward = action === 'geocode';
    const addr = parsed!.address;
    const lat = parsed!.latitude;
    const lng = parsed!.longitude;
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
}));
