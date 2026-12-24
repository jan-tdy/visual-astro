-- Enforce at most one favorite session per user and make switching atomic.

-- 1) Clean up existing duplicates (keep the most recently updated favorite per user).
UPDATE public.sessions s
SET is_favorite = false
WHERE s.is_favorite
  AND EXISTS (
    SELECT 1 FROM public.sessions o
    WHERE o.user_id = s.user_id AND o.is_favorite AND o.id <> s.id
      AND (o.updated_at, o.id) > (s.updated_at, s.id)
  );

-- 2) DB-level constraint.
CREATE UNIQUE INDEX IF NOT EXISTS sessions_one_favorite_per_user
  ON public.sessions (user_id) WHERE is_favorite;

-- 3) Atomic swap. p_id NULL clears the favorite. Runs as the caller (RLS applies).
CREATE OR REPLACE FUNCTION public.set_favorite_session(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF p_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sessions WHERE id = p_id AND user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'session not found';
  END IF;
  UPDATE public.sessions SET is_favorite = false
    WHERE user_id = v_uid AND is_favorite AND id IS DISTINCT FROM p_id;
  IF p_id IS NOT NULL THEN
    UPDATE public.sessions SET is_favorite = true WHERE id = p_id AND user_id = v_uid;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.set_favorite_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_favorite_session(uuid) TO authenticated;
