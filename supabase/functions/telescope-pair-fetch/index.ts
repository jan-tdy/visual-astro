import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';

// Step 3 of pairing: the Pi polls this with the pairing_id telescope-pair-init
// generated and returned to it in step 1 (unguessable — nobody else learns
// it), waiting for the observer to claim the code (telescope-pair-claim).
// Once claimed, this hands back the plaintext device token. The row is no
// longer deleted on first fetch: if the response is dropped before reaching
// the Pi, the Pi would get 'expired' on retry while an active, unrecoverable
// telescope_links row stays behind. Instead the first fetch marks the row
// 'delivered' and polls inside the expiry window (a few minutes) keep
// returning the token, so a lost response can be retried. Once expires_at
// passes, the next poll deletes the row, so the plaintext token never
// outlives the pairing window. verify_jwt is off for this function (see
// supabase/config.toml): the Pi has no Visual Astro user session.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const { pairing_id } = await req.json();
    if (typeof pairing_id !== 'string' || !UUID_RE.test(pairing_id)) {
      return new Response(JSON.stringify({ error: 'pairing_id must be a uuid' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );
    const { data: row } = await supabase
      .from('telescope_pairing_requests')
      .select('status, plaintext_token, expires_at')
      .eq('id', pairing_id)
      .maybeSingle();

    if (!row) {
      return new Response(JSON.stringify({ status: 'expired' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const r = row as { status: string; plaintext_token: string | null; expires_at: string };

    if (new Date(r.expires_at).getTime() <= Date.now()) {
      // Window closed (claimed-but-uncollected or delivered): drop the row so
      // no plaintext token lingers, and report it as a lapsed attempt.
      await supabase.from('telescope_pairing_requests').delete().eq('id', pairing_id);
      return new Response(JSON.stringify({ status: 'expired' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if ((r.status === 'claimed' || r.status === 'delivered') && r.plaintext_token) {
      // Idempotent: concurrent or repeated polls all get the same token until
      // expiry. Flip claimed -> delivered; the status guard makes it a no-op
      // for retries. Failing to record it must not block delivery.
      if (r.status === 'claimed') {
        await supabase
          .from('telescope_pairing_requests')
          .update({ status: 'delivered' })
          .eq('id', pairing_id)
          .eq('status', 'claimed');
      }
      return new Response(JSON.stringify({ status: 'claimed', device_token: r.plaintext_token }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (r.status === 'pending') {
      return new Response(JSON.stringify({ status: 'pending' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ status: 'expired' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
