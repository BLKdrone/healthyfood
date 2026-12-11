-- ==============================================================================
-- Plate Pal: pinned note at the top of a doctor <-> patient chat (2026-12-18)
-- Paste this whole file into Supabase Dashboard > SQL Editor and press Run.
-- Safe to run more than once. It does not delete any data.
-- Needs 2026-12-17-doctor-patient-chat.sql to have been run first.
--
-- Rules:
--   * One note per patient + doctor pair, up to 500 characters.
--   * Only the doctor can set or change it (while the patient is linked + subscribed).
--   * The patient and that doctor can read it (same rules as the messages).
--   * Removing the pin saves an empty note, so both screens update live.
-- ==============================================================================

-- 1. THE TABLE
CREATE TABLE IF NOT EXISTS public.chat_pins (
  patient_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (patient_id, doctor_id)
);

ALTER TABLE public.chat_pins ENABLE ROW LEVEL SECURITY;

-- Reading only. Saving goes through set_chat_pin below.
REVOKE ALL ON public.chat_pins FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.chat_pins FROM authenticated;
GRANT SELECT ON public.chat_pins TO authenticated;

-- 2. WHO CAN READ
DROP POLICY IF EXISTS "Patients can read their chat pin" ON public.chat_pins;
CREATE POLICY "Patients can read their chat pin"
  ON public.chat_pins FOR SELECT TO authenticated
  USING (auth.uid() = patient_id);

DROP POLICY IF EXISTS "Doctors can read chat pin with linked patients" ON public.chat_pins;
CREATE POLICY "Doctors can read chat pin with linked patients"
  ON public.chat_pins FOR SELECT TO authenticated
  USING (auth.uid() = doctor_id AND public.is_doctor_of(patient_id::text));

-- 3. DOCTOR SETS THE NOTE (an empty note = no pin)
CREATE OR REPLACE FUNCTION public.set_chat_pin(p_patient UUID, p_note TEXT)
RETURNS VOID AS $$
DECLARE
  v_note TEXT := btrim(coalesce(p_note, ''));
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_doctor_of(p_patient::text) THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;
  IF char_length(v_note) > 500 THEN
    RAISE EXCEPTION 'note_too_long';
  END IF;

  INSERT INTO public.chat_pins (patient_id, doctor_id, note, updated_at)
  VALUES (p_patient, auth.uid(), v_note, now())
  ON CONFLICT (patient_id, doctor_id)
  DO UPDATE SET note = EXCLUDED.note, updated_at = now();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.set_chat_pin(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_chat_pin(UUID, TEXT) TO authenticated;

-- 4. LIVE UPDATES so the patient sees a new note without refreshing
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_pins'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_pins;
  END IF;
END;
$$;
