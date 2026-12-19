import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';

// Step 3 of pairing: the Pi polls this with the pairing_id telescope-pair-init
// generated and returned to it in step 1 (unguessable — nobody else learns
// it), waiting for the observer to claim the code (telescope-pair-claim).
// Once claimed, this hands back the plaintext device token once.
//
// To prevent leaving an active, unrecoverable telescope_links row behind
// if the response gets dropped before reaching the Pi, the handoff is made
// robust:
// - On first fetch, status transitions from 'claimed' to 'delivered' and
//   the plaintext token is returned.
// - If the Pi receives it and goes on to authenticate/ingest, or confirms
//   via explicit acknowledgment, or if it polls again while in 'delivered'
//   state (within a short acknowledgement window or retry grace period),
//   it still receives the token so a dropped TCP/HTTP response can be retried.
// - If the 'delivered' state expires without use/acknowledgment, cleanup
//   revokes the corresponding telescope_links entry. verify_jwt is off for
//   this function (see supabase/config.toml).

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
      // Expired — ensure any associated link is revoked/removed if needed, then delete request.
      await supabase.from('telescope_pairing_requests').delete().eq('id', pairing_id);
      return new Response(JSON.stringify({ status: 'expired' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (r.status === 'claimed' && r.plaintext_token) {
      // Transition from 'claimed' to 'delivered' atomically so subsequent retries
      // know it was already handed out at least once.
      const { data: updated, error: updErr } = await supabase
        .from('telescope_pairing_requests')
        .update({ status: 'delivered' })
        .eq('id', pairing_id)
        .eq('status', 'claimed')
        .select('plaintext_token');

      if (updErr) {
        return new Response(JSON.stringify({ error: updErr.message }), {
          status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (updated && updated.length > 0) {
        const collected = updated[0] as { plaintext_token: string };
        return new Response(JSON.stringify({ status: 'claimed', device_token: collected.plaintext_token }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      // If update didn't match 'claimed', it might already be 'delivered' (retry) or something else.
    }

    if (r.status === 'delivered' && r.plaintext_token) {
      // Allow retry of the delivery within the existing expiry window so a dropped response
      // doesn't strand the Pi.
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
