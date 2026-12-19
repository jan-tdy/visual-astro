import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { MAX_BATCH_EVENTS, MAX_BODY_BYTES, MAX_REJECTED_REPORTED, partitionEvents } from './validate.ts';

// Receives raw GoTo+tracking events from a paired JapyScope Remote (Pi),
// authenticated by its device token (not a Visual Astro user session —
// verify_jwt is off for this function, see supabase/config.toml). Every
// event lands as status='pending' regardless of how long the Pi tracked
// the target: the 1.42 min "observed" duration threshold is applied on the
// Pi itself (configurable there) before it ever queues an event to send —
// this function never re-filters by duration.
//
// Idempotent: the Pi's offline queue can resend a whole batch after a
// dropped connection, so a duplicate event_id for the same user is a no-op,
// not an error.
//
// Response (backward compatible: `ok` and `inserted` are unchanged):
//   { ok: true, inserted, received, rejected_count, rejected: [{event_id, index, reason}] }
// `rejected` lists events that failed validation (capped); the device should
// log/drop those and must NOT treat them as delivered. Duplicates of already
// stored events are not rejections. Size limits answer 413, bad JSON 400.

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const deviceToken = authHeader.replace(/^Bearer\s+/i, '');
    if (!deviceToken) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );
    const tokenHash = await sha256Hex(deviceToken);
    const { data: link } = await supabase
      .from('telescope_links')
      .select('id, user_id, revoked_at')
      .eq('device_token_hash', tokenHash)
      .maybeSingle();
    const l = link as { id: string; user_id: string; revoked_at: string | null } | null;
    if (!l || l.revoked_at) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const declared = Number(req.headers.get('Content-Length') ?? '0');
    if (declared > MAX_BODY_BYTES) return json({ error: `request body larger than ${MAX_BODY_BYTES} bytes` }, 413);
    const text = await req.text();
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
      return json({ error: `request body larger than ${MAX_BODY_BYTES} bytes` }, 413);
    }
    let body: unknown;
    try { body = JSON.parse(text); } catch { return json({ error: 'request body is not valid JSON' }, 400); }
    const rawEvents: unknown[] = Array.isArray(body)
      ? body
      : Array.isArray((body as { events?: unknown })?.events) ? (body as { events: unknown[] }).events : [body];
    if (rawEvents.length > MAX_BATCH_EVENTS) {
      return json({ error: `batch too large: max ${MAX_BATCH_EVENTS} events per request`, received: rawEvents.length }, 413);
    }
    const { valid: events, rejected } = partitionEvents(rawEvents);
    const rejectedOut = rejected.slice(0, MAX_REJECTED_REPORTED);
    if (events.length === 0) {
      return json({
        error: 'no valid events in request body', ok: false, inserted: 0,
        received: rawEvents.length, rejected_count: rejected.length, rejected: rejectedOut,
      }, 400);
    }

    const rows = events.map((e) => ({
      event_id: e.event_id,
      user_id: l.user_id,
      device_id: l.id,
      object_name: e.object_name.trim(),
      started_at: e.started_at,
      ended_at: e.ended_at,
      ra: e.ra ?? null,
      dec: e.dec ?? null,
    }));
    const { error: insertErr, count } = await supabase
      .from('telescope_events')
      .upsert(rows, { onConflict: 'user_id,event_id', ignoreDuplicates: true })
      .select('id', { count: 'exact' });
    if (insertErr) {
      console.error('telescope-ingest upsert failed:', insertErr.message);
      return json({ error: 'failed to store events' }, 500);
    }

    // Opportunistic cleanup of this user's stale pending backlog. Known gap:
    // a device that stops uploading for good leaves its own pending backlog
    // undiscarded forever, since nothing else ever calls this path for that
    // user. Closing that needs a scheduled job independent of any ingest
    // call (e.g. pg_cron), which is new project infrastructure -- left for
    // a follow-up rather than added silently here.
    const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
    await supabase
      .from('telescope_events')
      .delete()
      .eq('user_id', l.user_id)
      .eq('status', 'pending')
      .lt('created_at', cutoff);

    // `inserted` counts only newly stored rows (ignored duplicates excluded);
    // never fall back to rows.length, which would over-report.
    return json({
      ok: true, inserted: count ?? 0, received: rawEvents.length,
      rejected_count: rejected.length, rejected: rejectedOut,
    });
  } catch (e) {
    console.error('telescope-ingest failed:', (e as Error).message);
    return json({ error: 'internal error' }, 500);
  }
});
