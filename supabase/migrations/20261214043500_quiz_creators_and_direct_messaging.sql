-- Add quiz_id context to support_messages and public/authenticated RPCs for quiz creator info & multi-conversation messaging

-- 1. Optional quiz_id on support_messages
ALTER TABLE public.support_messages
  ADD COLUMN IF NOT EXISTS quiz_id UUID REFERENCES public.quizzes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_support_messages_quiz_id
  ON public.support_messages(quiz_id)
  WHERE quiz_id IS NOT NULL;

-- 2. Public-safe RPC to fetch quiz creator display metadata (no sensitive fields like email/phone/fin/utis)
CREATE OR REPLACE FUNCTION public.get_quiz_creators(p_user_ids UUID[])
RETURNS TABLE(
  user_id UUID,
  full_name TEXT,
  avatar_url TEXT,
  specialty TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.user_id,
    COALESCE(NULLIF(trim(p.full_name), ''), 'Müəllim')::TEXT AS full_name,
    p.avatar_url,
    p.specialty
  FROM public.profiles p
  WHERE p.user_id = ANY(p_user_ids);
$$;

GRANT EXECUTE ON FUNCTION public.get_quiz_creators(UUID[]) TO anon, authenticated;

-- 3. Authenticated RPC for any user (student/teacher/admin) to list their own direct conversations
CREATE OR REPLACE FUNCTION public.get_user_conversations()
RETURNS TABLE(
  user_id UUID,
  full_name TEXT,
  avatar_url TEXT,
  role TEXT,
  last_message TEXT,
  last_message_at TIMESTAMPTZ,
  unread_count BIGINT,
  last_quiz_id UUID
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Giriş tələb olunur';
  END IF;

  RETURN QUERY
  WITH my_messages AS (
    SELECT
      m.id,
      m.sender_id,
      m.receiver_id,
      m.content,
      m.is_read,
      m.created_at,
      m.quiz_id,
      CASE
        WHEN m.sender_id = v_uid THEN m.receiver_id
        ELSE m.sender_id
      END AS other_user_id
    FROM public.support_messages m
    WHERE m.sender_id = v_uid OR m.receiver_id = v_uid
  ),
  last_messages AS (
    SELECT DISTINCT ON (mm.other_user_id)
      mm.other_user_id,
      mm.content AS last_message,
      mm.created_at AS last_message_at,
      mm.quiz_id AS last_quiz_id
    FROM my_messages mm
    WHERE mm.other_user_id IS NOT NULL AND mm.other_user_id <> v_uid
    ORDER BY mm.other_user_id, mm.created_at DESC
  ),
  unread_counts AS (
    SELECT
      mm.sender_id AS other_user_id,
      COUNT(*) AS unread_count
    FROM my_messages mm
    WHERE mm.receiver_id = v_uid AND mm.is_read = FALSE
    GROUP BY mm.sender_id
  )
  SELECT
    p.user_id,
    COALESCE(NULLIF(trim(p.full_name), ''), 'İstifadəçi')::TEXT AS full_name,
    p.avatar_url,
    COALESCE(ur.role::text, 'student')::TEXT AS role,
    lm.last_message,
    lm.last_message_at,
    COALESCE(uc.unread_count, 0::bigint) AS unread_count,
    lm.last_quiz_id
  FROM last_messages lm
  JOIN public.profiles p ON p.user_id = lm.other_user_id
  LEFT JOIN public.user_roles ur ON ur.user_id = p.user_id
  LEFT JOIN unread_counts uc ON uc.other_user_id = p.user_id
  ORDER BY lm.last_message_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_user_conversations() TO authenticated;

-- 4. Update notification trigger so direct messages deep-link to /chat?to=<sender_id>
CREATE OR REPLACE FUNCTION public.handle_new_support_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
BEGIN
    INSERT INTO public.notifications (user_id, title, description, type, link)
    VALUES (
        NEW.receiver_id,
        'Yeni mesaj',
        'Sizə yeni mesaj gəldi.',
        'info',
        CASE
            WHEN has_role(NEW.receiver_id, 'admin'::app_role) THEN '/admin/chat'
            ELSE '/chat?to=' || NEW.sender_id::text
        END
    );
    RETURN NEW;
END;
$function$;
