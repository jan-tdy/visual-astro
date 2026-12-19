import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';

// Step 1 of pairing a JapyScope Remote (Pi) to a Visual Astro account.
// Takes no input: the pairing_id and the 6-digit code are both generated
// HERE, server-side, and returned to the caller in this one response — the
// Pi never invents either value itself and never sends a code_hash.
//
// This matters: if the Pi generated the code/pairing_id and merely told us
// their hash, anyone (this endpoint has no auth — see below) could register
// their own pairing_id against a code_hash of their choosing, including
// pre-registering hashes for the whole 6-digit space. Whichever code the
// observer later types into telescope-pair-claim would then match the
// attacker's row instead of the real Pi's, and the attacker could retrieve
// the resulting device token via telescope-pair-fetch using the pairing_id
// they chose. Minting both values here closes that off: a caller only ever
// learns the pairing_id/code pair this endpoint generated for *their own*
// call, never one influenced by, or usable to intercept, anyone else's.
//
// verify_jwt is off for this function (see supabase/config.toml) — the Pi
// has no Supabase user session at this point.

const PAIRING_TTL_MS = 10 * 60 * 1000;

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Uniform digits: rejection-sample Uint32 values so there is no modulo bias.
function randomSixDigitCode(): string {
  const limit = Math.floor(0x100000000 / 1_000_000) * 1_000_000;
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return (buf[0] % 1_000_000).toString().padStart(6, '0');
}

// Abuse limits (see telescope_pair_init_gate in the migration).
const IP_LIMIT = 10; // init calls per source IP per window
const WINDOW_SECS = 10 * 60;
const PENDING_CAP = 200; // max outstanding unexpired pairing rows, globally
const MAX_CODE_ATTEMPTS = 8; // retries when a freshly rolled code collides

function clientIp(req: Request): string {
  return (
    req.headers.get('cf-connecting-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0].trim() ??
    'unknown'
  );
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );
    const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
      new Response(JSON.stringify(body), {
        status, headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extra },
      });

    // Purges all expired rows, then enforces the per-IP rate limit and the
    // global cap on outstanding pairing rows.
    const { data: gate, error: gateError } = await supabase.rpc('telescope_pair_init_gate', {
      p_ip_hash: await sha256Hex(clientIp(req)),
      p_ip_limit: IP_LIMIT,
      p_pending_cap: PENDING_CAP,
      p_window_secs: WINDOW_SECS,
    });
    if (gateError) return json({ error: gateError.message }, 500);
    if (gate === 'ip_limited') {
      return json({ error: 'Too many pairing requests, try again later' }, 429, { 'Retry-After': String(WINDOW_SECS) });
    }
    if (gate === 'capacity') {
      return json({ error: 'Pairing is busy, try again in a few minutes' }, 503, { 'Retry-After': '60' });
    }

    const expiresAt = new Date(Date.now() + PAIRING_TTL_MS).toISOString();
    const pairingId = crypto.randomUUID();
    let code = '';
    let inserted = false;
    let lastError: { message: string } | null = null;
    // A collision with another live pending code trips the partial unique
    // index (23505): roll a fresh code instead of failing the request.
    for (let i = 0; i < MAX_CODE_ATTEMPTS && !inserted; i++) {
      code = randomSixDigitCode();
      const { error } = await supabase.from('telescope_pairing_requests').insert({
        id: pairingId,
        code_hash: await sha256Hex(code),
        status: 'pending',
        expires_at: expiresAt,
      });
      if (!error) inserted = true;
      else if ((error as { code?: string }).code === '23505') lastError = error;
      else return json({ error: error.message }, 500);
    }
    if (!inserted) return json({ error: lastError?.message ?? 'Could not allocate a pairing code' }, 503, { 'Retry-After': '5' });
    return new Response(JSON.stringify({ ok: true, pairing_id: pairingId, code, expires_at: expiresAt }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
