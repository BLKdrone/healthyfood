-- ==============================================================================
-- Plate Pal: two-way doctor <-> patient chat (2026-12-17)
-- Paste this whole file into Supabase Dashboard > SQL Editor and press Run.
-- Safe to run more than once. It does not delete any data.
--
-- Privacy rules:
--   * Every message belongs to one patient + doctor pair.
--   * The doctor can read/send only while the patient is linked to them and on
--     the subscription plan (public.is_doctor_of, same as the other doctor rules).
--   * The patient can always read their own messages, and can send only to their
--     current doctor.
--   * A new doctor never sees the patient's chat with a previous doctor.
--   * Nobody can edit or delete messages from the app. Only the receiver can mark
--     a message as read.
-- ==============================================================================

-- 1. THE TABLE
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ,
  CHECK (sender_id = patient_id OR sender_id = doctor_id)
);

CREATE INDEX IF NOT EXISTS chat_messages_pair_idx
  ON public.chat_messages (patient_id, doctor_id, created_at);
CREATE INDEX IF NOT EXISTS chat_messages_doctor_unread_idx
  ON public.chat_messages (doctor_id) WHERE read_at IS NULL;

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- Reading only. Sending and marking read go through the functions below.
REVOKE ALL ON public.chat_messages FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.chat_messages FROM authenticated;
GRANT SELECT ON public.chat_messages TO authenticated;

-- 2. WHO CAN READ
DROP POLICY IF EXISTS "Patients can read their chat" ON public.chat_messages;
CREATE POLICY "Patients can read their chat"
  ON public.chat_messages FOR SELECT TO authenticated
  USING (auth.uid() = patient_id);

DROP POLICY IF EXISTS "Doctors can read chat with linked patients" ON public.chat_messages;
CREATE POLICY "Doctors can read chat with linked patients"
  ON public.chat_messages FOR SELECT TO authenticated
  USING (auth.uid() = doctor_id AND public.is_doctor_of(patient_id::text));

-- 3. SEND A MESSAGE. Pass the patient's id (a patient passes their own id).
CREATE OR REPLACE FUNCTION public.send_chat_message(p_patient UUID, p_body TEXT)
RETURNS public.chat_messages AS $$
DECLARE
  v_doctor UUID;
  v_plan TEXT;
  v_row public.chat_messages;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_signed_in';
  END IF;
  IF p_body IS NULL OR char_length(btrim(p_body)) = 0 THEN
    RAISE EXCEPTION 'empty_message';
  END IF;
  IF char_length(btrim(p_body)) > 2000 THEN
    RAISE EXCEPTION 'message_too_long';
  END IF;

  IF auth.uid() = p_patient THEN
    -- Patient writing to their current doctor
    SELECT plan INTO v_plan FROM public.profiles WHERE id = auth.uid();
    IF v_plan IS DISTINCT FROM 'subscription' THEN
      RAISE EXCEPTION 'subscription_required';
    END IF;
    SELECT doctor_id INTO v_doctor FROM public.doctor_patients WHERE patient_id = auth.uid();
    IF v_doctor IS NULL THEN
      RAISE EXCEPTION 'no_doctor';
    END IF;
  ELSE
    -- Doctor writing to a linked, subscribed patient
    IF NOT public.is_doctor_of(p_patient::text) THEN
      RAISE EXCEPTION 'not_allowed';
    END IF;
    v_doctor := auth.uid();
  END IF;

  INSERT INTO public.chat_messages (patient_id, doctor_id, sender_id, body)
  VALUES (p_patient, v_doctor, auth.uid(), btrim(p_body))
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 4. MARK AS READ everything the other side sent in this chat. Returns how many.
CREATE OR REPLACE FUNCTION public.mark_chat_read(p_patient UUID)
RETURNS INTEGER AS $$
DECLARE
  v_doctor UUID;
  v_count INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 0;
  END IF;

  IF auth.uid() = p_patient THEN
    SELECT doctor_id INTO v_doctor FROM public.doctor_patients WHERE patient_id = auth.uid();
    IF v_doctor IS NULL THEN
      RETURN 0;
    END IF;
  ELSIF public.is_doctor_of(p_patient::text) THEN
    v_doctor := auth.uid();
  ELSE
    RETURN 0;
  END IF;

  UPDATE public.chat_messages
  SET read_at = now()
  WHERE patient_id = p_patient
    AND doctor_id = v_doctor
    AND sender_id <> auth.uid()
    AND read_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.send_chat_message(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_chat_read(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_chat_message(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_chat_read(UUID) TO authenticated;

-- 5. LIVE UPDATES: new messages and "Read" appear without refreshing.
--    (Realtime still applies the read rules above, so nobody receives others' messages.)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
  END IF;
END;
$$;
