CREATE TABLE IF NOT EXISTS public.buddy_connections (
  user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  buddy_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, buddy_id)
);

CREATE INDEX IF NOT EXISTS idx_buddy_connections_user_id ON public.buddy_connections(user_id);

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

DROP POLICY IF EXISTS "posts_delete_own" ON public.posts;
CREATE POLICY "posts_delete_own"
  ON public.posts FOR DELETE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "bookmarks_delete_own" ON public.bookmarks;
CREATE POLICY "bookmarks_delete_own"
  ON public.bookmarks FOR DELETE
  USING (auth.uid() = user_id);
