import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

import { getCorsHeaders } from '../_shared/cors.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import { BrowserSessionCancelContracts } from '../_shared/contracts.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

Deno.serve(
  handlerComTelemetria('browser-session-cancel', async (req) => {
    const corsHeaders = getCorsHeaders(req);
    const identifier = getRateLimitIdentifier(req);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.light);
    if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);
    if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
    try {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader?.startsWith('Bearer ')) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const supabase = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userData, error: userErr } = await supabase.auth.getUser(
        authHeader.replace('Bearer ', ''),
      );
      if (userErr || !userData?.user) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      // Antes: 400 com `{ error: {...fieldErrors} }` — e corpo não-JSON virava 500, porque
      // `req.json()` estourava sem `.catch`. Agora: 400 `Invalid request body` para JSON
      // quebrado e 422 canônico (`code: VALIDATION_ERROR` + `fields[]`) para payload inválido.
      const { data: parsed, error: validationError } = await parseBody(
        req,
        BrowserSessionCancelContracts,
        { defaultVersion: 'v1' },
      );
      if (validationError) return validationError;
      const { error } = await supabase
        .from('browser_sessions')
        .update({ status: 'cancelled', ended_at: new Date().toISOString() })
        .eq('id', parsed!.session_id)
        .eq('user_id', userData.user.id)
        .eq('status', 'running');
      if (error) throw error;
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (e) {
      console.error('browser-session-cancel error:', e);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }),
);
