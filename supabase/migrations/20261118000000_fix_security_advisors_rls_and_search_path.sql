-- Fix Supabase Security Advisors:
-- 1. Enable Row Level Security (RLS) on buddy_connections and buddy_messages
-- 2. Lock search_path on compute_post_golden_card()

ALTER TABLE public.buddy_connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "buddy_connections_select_own" ON public.buddy_connections;
CREATE POLICY "buddy_connections_select_own"
  ON public.buddy_connections FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "buddy_connections_insert_own" ON public.buddy_connections;
CREATE POLICY "buddy_connections_insert_own"
  ON public.buddy_connections FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "buddy_connections_delete_own" ON public.buddy_connections;
CREATE POLICY "buddy_connections_delete_own"
  ON public.buddy_connections FOR DELETE
  USING (auth.uid() = user_id);

ALTER TABLE public.buddy_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "buddy_messages_select_own" ON public.buddy_messages;
CREATE POLICY "buddy_messages_select_own"
  ON public.buddy_messages FOR SELECT
  USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

DROP POLICY IF EXISTS "buddy_messages_insert_own" ON public.buddy_messages;
CREATE POLICY "buddy_messages_insert_own"
  ON public.buddy_messages FOR INSERT
  WITH CHECK (auth.uid() = sender_id);

CREATE OR REPLACE FUNCTION public.compute_post_golden_card()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.cultural_tip IS NOT NULL AND btrim(NEW.cultural_tip) <> '' THEN
    NEW.is_golden_card := true;
    NEW.completeness_score := 100;
  ELSIF NEW.key_word IS NOT NULL AND btrim(NEW.key_word) <> '' AND NEW.caption IS NOT NULL AND btrim(NEW.caption) <> '' THEN
    NEW.is_golden_card := COALESCE(NEW.is_golden_card, false);
    IF NEW.completeness_score IS NULL OR NEW.completeness_score < 70 THEN
      NEW.completeness_score := 70;
    END IF;
  ELSE
    NEW.is_golden_card := false;
    NEW.completeness_score := 40;
  END IF;
  RETURN NEW;
END;
$$;
