-- Hardening for the unauthenticated telescope-pair-init endpoint (#333):
--  * purge every expired pairing row on each init (abandoned handshakes,
--    including claimed rows still holding a plaintext token, no longer linger)
--  * per-source-IP fixed-window rate limit
--  * global cap on outstanding unexpired pairing rows, so flooding init can't
--    make the 10^6 code space cheaper to brute-force (K live codes => K/10^6
--    per guess)
-- Done in one SQL function so the purge/count/limit steps share a transaction.

CREATE TABLE public.telescope_pair_init_attempts (
  ip_hash text NOT NULL,
  window_start timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  PRIMARY KEY (ip_hash, window_start)
);

REVOKE ALL ON public.telescope_pair_init_attempts FROM anon, authenticated;
GRANT ALL ON public.telescope_pair_init_attempts TO service_role;

ALTER TABLE public.telescope_pair_init_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "telescope_pair_init_attempts_deny_clients" ON public.telescope_pair_init_attempts
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- Returns 'ok', 'ip_limited' or 'capacity'.
CREATE OR REPLACE FUNCTION public.telescope_pair_init_gate(
  p_ip_hash text,
  p_ip_limit integer,
  p_pending_cap integer,
  p_window_secs integer
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_window timestamptz;
  v_attempts integer;
  v_pending integer;
BEGIN
  DELETE FROM public.telescope_pairing_requests WHERE expires_at <= now();

  v_window := to_timestamp(floor(extract(epoch FROM now()) / p_window_secs) * p_window_secs);
  DELETE FROM public.telescope_pair_init_attempts
    WHERE window_start < now() - make_interval(secs => p_window_secs * 2);

  INSERT INTO public.telescope_pair_init_attempts AS a (ip_hash, window_start, attempts)
    VALUES (p_ip_hash, v_window, 1)
    ON CONFLICT (ip_hash, window_start) DO UPDATE SET attempts = a.attempts + 1
    RETURNING a.attempts INTO v_attempts;
  IF v_attempts > p_ip_limit THEN
    RETURN 'ip_limited';
  END IF;

  SELECT count(*) INTO v_pending FROM public.telescope_pairing_requests;
  IF v_pending >= p_pending_cap THEN
    RETURN 'capacity';
  END IF;
  RETURN 'ok';
END;
$$;

REVOKE ALL ON FUNCTION public.telescope_pair_init_gate(text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.telescope_pair_init_gate(text, integer, integer, integer) TO service_role;
