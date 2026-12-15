import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { z } from '../_shared/mod.ts';

import { getCorsHeaders } from '../_shared/cors.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
const Schema = z.object({ session_id: z.string().uuid() });

Deno.serve(
  handlerComTelemetria('browser-session-cancel', async (req: Request) => {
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
      const parsed = Schema.safeParse(await req.json());
      if (!parsed.success) {
        return new Response(JSON.stringify({ error: parsed.error.flatten().fieldErrors }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const { error } = await supabase
        .from('browser_sessions')
        .update({ status: 'cancelled', ended_at: new Date().toISOString() })
        .eq('id', parsed.data.session_id)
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
