-- telescope-pair-fetch now marks a pairing row 'delivered' on first fetch
-- (instead of deleting it) so a dropped response can be retried within the
-- expiry window. Allow the new status.
ALTER TABLE public.telescope_pairing_requests
  DROP CONSTRAINT IF EXISTS telescope_pairing_requests_status_check;
ALTER TABLE public.telescope_pairing_requests
  ADD CONSTRAINT telescope_pairing_requests_status_check
  CHECK (status IN ('pending', 'claimed', 'delivered'));
