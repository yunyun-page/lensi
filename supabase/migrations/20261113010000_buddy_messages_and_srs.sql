CREATE TABLE IF NOT EXISTS public.buddy_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  receiver_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  message text NOT NULL,
  shared_word varchar(100) DEFAULT '',
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_buddy_messages_pair ON public.buddy_messages(sender_id, receiver_id, created_at DESC);

ALTER TABLE public.buddy_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "buddy_messages_select_own" ON public.buddy_messages;
CREATE POLICY "buddy_messages_select_own"
  ON public.buddy_messages FOR SELECT
  USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

DROP POLICY IF EXISTS "buddy_messages_insert_own" ON public.buddy_messages;
CREATE POLICY "buddy_messages_insert_own"
  ON public.buddy_messages FOR INSERT
  WITH CHECK (auth.uid() = sender_id);

INSERT INTO public.buddy_messages (
  id, sender_id, receiver_id, message, shared_word, created_at
)
VALUES
  (
    '55555555-5555-4555-8555-555555555501',
    '11111111-1111-4111-8111-111111111103',
    '11111111-1111-4111-8111-111111111101',
    '¡Hola Jihoon! 서울의 겨울 포장마차 어묵 국물 사진 정말 따뜻해 보여요. 마드리드에서는 오후 햇살 아래 Sobremesa를 즐기는 중이에요!',
    'Sobremesa',
    now() - interval '2 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555502',
    '11111111-1111-4111-8111-111111111102',
    '11111111-1111-4111-8111-111111111101',
    '지훈님 안녕하세요! ''시원하다''가 뜨거운 국물에도 쓰인다는 문화 팁 정말 흥미로웠어요. 도쿄는 오늘 木漏れ日가 아주 맑아요 🌿',
    '木漏れ日 (Komorebi)',
    now() - interval '50 minutes'
  )
ON CONFLICT (id) DO NOTHING;
