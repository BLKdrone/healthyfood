-- ==============================================================================
-- Plate Pal: Healthy Eating Companion Database Schema
-- Supabase Postgres Migration with Row-Level Security (RLS)
-- ==============================================================================

-- 1. PROFILES TABLE
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  display_name TEXT DEFAULT 'Plate Pal Friend',
  avatar_url TEXT,
  streak_count INT NOT NULL DEFAULT 0,
  best_streak INT NOT NULL DEFAULT 0,
  streak_freezes INT NOT NULL DEFAULT 0,
  xp INT NOT NULL DEFAULT 0,
  level INT NOT NULL DEFAULT 1,
  level_name TEXT NOT NULL DEFAULT 'Beginner Eater',
  league TEXT NOT NULL DEFAULT 'Bronze',
  avatar_mascot TEXT NOT NULL DEFAULT 'happy',
  badges JSONB,
  tracked_nutrients TEXT[] NOT NULL DEFAULT ARRAY['calories', 'protein_g', 'carbs_g', 'sodium_mg'],
  -- 'free' = general-guideline limits; 'subscription' = doctor can set limits (admin-only column)
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'subscription')),
  -- 'doctor' accounts get an automatic doctor_code (admin-only columns)
  role TEXT NOT NULL DEFAULT 'patient' CHECK (role IN ('patient', 'doctor')),
  doctor_code TEXT UNIQUE,
  -- Setup screens: empty until a new user finishes them
  onboarded_at TIMESTAMPTZ,
  -- Plan chosen during setup. Only a request: the admin turns a subscription on with `plan`
  requested_plan TEXT CHECK (requested_plan IN ('free', 'subscription')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. GOALS TABLE (e.g. Lower sodium, Control blood sugar, Maintain weight)
CREATE TABLE IF NOT EXISTS public.goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_key TEXT NOT NULL,
  label TEXT NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. DAILY TARGETS TABLE
CREATE TABLE IF NOT EXISTS public.daily_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_date DATE NOT NULL DEFAULT CURRENT_DATE,
  calorie_target INT NOT NULL DEFAULT 2000,
  sodium_limit_mg INT NOT NULL DEFAULT 1800,
  carbs_limit_g INT NOT NULL DEFAULT 175,
  protein_target_g INT NOT NULL DEFAULT 90,
  water_target_ml INT NOT NULL DEFAULT 2000,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, target_date)
);

-- 4. MEALS TABLE
CREATE TABLE IF NOT EXISTS public.meals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner', 'snack')),
  image_url TEXT,
  portion_score NUMERIC(3,1) NOT NULL DEFAULT 9.0 CHECK (portion_score >= 0 AND portion_score <= 10),
  calories INT NOT NULL DEFAULT 0,
  sodium_mg INT NOT NULL DEFAULT 0,
  carbs_g INT NOT NULL DEFAULT 0,
  protein_g INT NOT NULL DEFAULT 0,
  friendly_note TEXT,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Intake tracking ("how much did you actually eat")
  status TEXT CHECK (status IN ('pending_intake', 'intake_confirmed')),
  intake_confirmed_at TIMESTAMPTZ,
  reminder_scheduled_at TIMESTAMPTZ,
  components JSONB,
  estimated_calories INT,
  estimated_sodium_mg INT,
  estimated_carbs_g INT,
  estimated_protein_g INT,
  nutrients JSONB,
  estimated_nutrients JSONB,
  -- Bounding box of the plate/bowl in the photo (percent of image); food outlines live in `components`
  plate JSONB
);

-- 5. USER POINTS TABLE
CREATE TABLE IF NOT EXISTS public.user_points (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  points_balance INT NOT NULL DEFAULT 350,
  total_earned INT NOT NULL DEFAULT 850,
  tier TEXT NOT NULL DEFAULT 'Portion Pro',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. PARTNERS TABLE (Ecosystem partners)
CREATE TABLE IF NOT EXISTS public.partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  logo_url TEXT,
  website_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. OFFERS TABLE
CREATE TABLE IF NOT EXISTS public.offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  points_cost INT NOT NULL DEFAULT 150,
  discount_code TEXT,
  badge_text TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. REWARDS TABLE (User claimed offers)
CREATE TABLE IF NOT EXISTS public.rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  offer_id UUID NOT NULL REFERENCES public.offers(id) ON DELETE CASCADE,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'used', 'expired'))
);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rewards ENABLE ROW LEVEL SECURITY;

-- Profiles: users only see and update their own profile
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

-- Goals: users only see and manage their own goals
CREATE POLICY "Users can view own goals"
  ON public.goals FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own goals"
  ON public.goals FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own goals"
  ON public.goals FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own goals"
  ON public.goals FOR DELETE
  USING (auth.uid() = user_id);

-- Daily targets: users only see and manage their targets
CREATE POLICY "Users can view own daily targets"
  ON public.daily_targets FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own daily targets"
  ON public.daily_targets FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own daily targets"
  ON public.daily_targets FOR UPDATE
  USING (auth.uid() = user_id);

-- Meals: users only see and manage their logged meals
CREATE POLICY "Users can view own meals"
  ON public.meals FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own meals"
  ON public.meals FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own meals"
  ON public.meals FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own meals"
  ON public.meals FOR DELETE
  USING (auth.uid() = user_id);

-- User points: users only see their points
CREATE POLICY "Users can view own points"
  ON public.user_points FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can update own points"
  ON public.user_points FOR UPDATE
  USING (auth.uid() = user_id);

-- Partners & Offers: readable by any authenticated user
CREATE POLICY "Anyone can view partners"
  ON public.partners FOR SELECT
  USING (true);

CREATE POLICY "Anyone can view active offers"
  ON public.offers FOR SELECT
  USING (is_active = true);

-- Rewards: users only see and claim their rewards
CREATE POLICY "Users can view own rewards"
  ON public.rewards FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own rewards"
  ON public.rewards FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- ==============================================================================
-- AUTOMATIC PROFILE CREATION TRIGGER ON AUTH SIGNUP
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (new.id, new.email, COALESCE(new.raw_user_meta_data->>'full_name', 'Plate Pal Friend'));

  INSERT INTO public.user_points (user_id, points_balance, total_earned)
  VALUES (new.id, 100, 100);

  INSERT INTO public.goals (user_id, goal_key, label, description, is_active)
  VALUES 
    (new.id, 'lower_sodium', 'Lower sodium', 'Keep daily intake under 1,800mg', true),
    (new.id, 'control_blood_sugar', 'Control blood sugar', 'Pair carbs with protein & fiber', true),
    (new.id, 'maintain_weight', 'Maintain weight', 'Fill 50% plate with colorful veggies', true);

  INSERT INTO public.daily_targets (user_id, calorie_target, sodium_limit_mg, carbs_limit_g, protein_target_g)
  VALUES (new.id, 2000, 1800, 175, 90);

  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ==============================================================================
-- PLANS & DOCTOR-SET NUTRIENT LIMITS
-- ==============================================================================

-- Users may only change the profile columns the app edits; `plan` is admin-only.
-- When a new user-editable column is added to profiles, add it to this list.
REVOKE UPDATE ON public.profiles FROM anon, authenticated;
GRANT UPDATE (
  display_name, avatar_url, avatar_mascot,
  streak_count, best_streak, streak_freezes,
  xp, level, level_name, league, badges,
  tracked_nutrients, onboarded_at, requested_plan, updated_at
) ON public.profiles TO authenticated;
-- Profiles are created by the sign-up trigger, never by users.
REVOKE INSERT ON public.profiles FROM anon, authenticated;

-- One row per patient per nutrient; used only on the 'subscription' plan.
CREATE TABLE IF NOT EXISTS public.nutrient_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  nutrient_key TEXT NOT NULL,
  amount NUMERIC NOT NULL CHECK (amount > 0),
  set_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  note TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, nutrient_key)
);

ALTER TABLE public.nutrient_limits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own nutrient limits"
  ON public.nutrient_limits FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- ==============================================================================
-- PRIVATE MEAL PHOTO STORAGE
-- Each user can only upload/view/delete photos in a folder named with their user id.
-- The app opens photos through short-lived signed links, never public URLs.
-- ==============================================================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('meal-images', 'meal-images', false)
ON CONFLICT (id) DO UPDATE SET public = false;

CREATE POLICY "Users can upload own meal images"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'meal-images' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Users can view own meal images"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'meal-images' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Users can delete own meal images"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'meal-images' AND (storage.foldername(name))[1] = auth.uid()::text);

-- ==============================================================================
-- SEED DATA FOR PARTNERS & OFFERS
-- ==============================================================================

INSERT INTO public.partners (id, name, category, description, logo_url, website_url)
VALUES 
  ('11111111-1111-1111-1111-111111111111', 'Green Leaf Organic Farms', 'farm_fresh', 'Hand-picked organic CSA boxes delivered straight to your door.', '🥬', 'https://example.com/greenleaf'),
  ('22222222-2222-2222-2222-222222222222', 'Sprout Kitchen & Cafe', 'healthy_eats', 'Low-sodium macro-balanced grain bowls and slow cold-pressed juices.', '🥗', 'https://example.com/sprout'),
  ('33333333-3333-3333-3333-333333333333', 'PureCare Telehealth', 'wellness', 'Licensed clinical dietitian consultations & metabolic health checks.', '🩺', 'https://example.com/purecare')
ON CONFLICT DO NOTHING;

INSERT INTO public.offers (id, partner_id, title, description, points_cost, discount_code, badge_text)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', '$15 Off Your First Veggie Crate', 'Redeem 200 Pal Points for $15 off locally harvested seasonal organic greens.', 200, 'PALVEGGIE15', 'Popular'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'Free Avocado Super-Side at Sprout', 'Claim a complimentary portion-approved heart-healthy side with any bowl.', 150, 'PALAVO', 'Healthy Choice'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', '33333333-3333-3333-3333-333333333333', 'Free 20-min Nutritionist Review', 'Get personalized feedback on your Plate Pal logs from a registered dietitian.', 400, 'PALDIETITIAN', 'Doctor Rx')
ON CONFLICT DO NOTHING;

-- ==============================================================================
-- DOCTOR ACCOUNTS & PATIENT LINKING (admin sets profiles.role = 'doctor')
-- ==============================================================================

-- Give every new doctor a short code (no easily-confused letters like O/0, I/1).
CREATE OR REPLACE FUNCTION public.assign_doctor_code()
RETURNS TRIGGER AS $$
DECLARE
  alphabet CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  new_code TEXT;
BEGIN
  IF NEW.role = 'doctor' AND NEW.doctor_code IS NULL THEN
    LOOP
      new_code := 'DR-';
      FOR i IN 1..4 LOOP
        new_code := new_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
      END LOOP;
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.profiles WHERE doctor_code = new_code);
    END LOOP;
    NEW.doctor_code := new_code;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS on_profile_role_set ON public.profiles;
CREATE TRIGGER on_profile_role_set
  BEFORE INSERT OR UPDATE OF role ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.assign_doctor_code();

-- 2. LINK TABLE: one row per patient (so one doctor per patient)
CREATE TABLE IF NOT EXISTS public.doctor_patients (
  patient_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  linked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (patient_id <> doctor_id)
);
CREATE INDEX IF NOT EXISTS doctor_patients_doctor_idx ON public.doctor_patients (doctor_id);

ALTER TABLE public.doctor_patients ENABLE ROW LEVEL SECURITY;

-- Both sides can see their own link. Only the patient can remove it (disconnect).
-- There is no INSERT rule: links are only created by link_doctor() below.
DROP POLICY IF EXISTS "Patients and doctors can view their links" ON public.doctor_patients;
CREATE POLICY "Patients and doctors can view their links"
  ON public.doctor_patients FOR SELECT TO authenticated
  USING (auth.uid() = patient_id OR auth.uid() = doctor_id);

DROP POLICY IF EXISTS "Patients can disconnect their doctor" ON public.doctor_patients;
CREATE POLICY "Patients can disconnect their doctor"
  ON public.doctor_patients FOR DELETE TO authenticated
  USING (auth.uid() = patient_id);

-- 3. HELPER: is the signed-in user the doctor of this patient (and is the patient subscribed)?
--    Takes text so it also works with photo folder names.
CREATE OR REPLACE FUNCTION public.is_doctor_of(patient TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.doctor_patients dp
    JOIN public.profiles p ON p.id = dp.patient_id
    WHERE dp.doctor_id = auth.uid()
      AND dp.patient_id::text = patient
      AND p.plan = 'subscription'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.is_doctor_of(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_doctor_of(TEXT) TO authenticated;

-- 4. PATIENT ACTIONS (secure functions, so patients never browse the doctors list)

-- Look up a doctor's name from a code, to show before the patient confirms.
CREATE OR REPLACE FUNCTION public.preview_doctor(code TEXT)
RETURNS TEXT AS $$
  SELECT display_name FROM public.profiles
  WHERE role = 'doctor' AND doctor_code = upper(trim(code))
  LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Link the signed-in patient to the doctor with this code. Returns the doctor's name.
CREATE OR REPLACE FUNCTION public.link_doctor(code TEXT)
RETURNS TEXT AS $$
DECLARE
  my_plan TEXT;
  doc RECORD;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_signed_in';
  END IF;

  SELECT plan INTO my_plan FROM public.profiles WHERE id = auth.uid();
  IF my_plan IS DISTINCT FROM 'subscription' THEN
    RAISE EXCEPTION 'subscription_required';
  END IF;

  SELECT id, display_name INTO doc FROM public.profiles
  WHERE role = 'doctor' AND doctor_code = upper(trim(code));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'doctor_not_found';
  END IF;
  IF doc.id = auth.uid() THEN
    RAISE EXCEPTION 'cannot_link_self';
  END IF;

  INSERT INTO public.doctor_patients (patient_id, doctor_id)
  VALUES (auth.uid(), doc.id)
  ON CONFLICT (patient_id) DO UPDATE SET doctor_id = EXCLUDED.doctor_id, linked_at = now();

  RETURN doc.display_name;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- The signed-in patient's current doctor (name + since when), or no rows.
CREATE OR REPLACE FUNCTION public.my_doctor()
RETURNS TABLE (doctor_name TEXT, linked_at TIMESTAMPTZ) AS $$
  SELECT p.display_name, dp.linked_at
  FROM public.doctor_patients dp
  JOIN public.profiles p ON p.id = dp.doctor_id
  WHERE dp.patient_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.preview_doctor(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.link_doctor(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_doctor() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_doctor(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_doctor(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_doctor() TO authenticated;

-- 5. DOCTOR READ ACCESS to linked (subscribed) patients. Read-only.
DROP POLICY IF EXISTS "Doctors can view linked patients" ON public.profiles;
CREATE POLICY "Doctors can view linked patients"
  ON public.profiles FOR SELECT TO authenticated
  USING (public.is_doctor_of(id::text));

DROP POLICY IF EXISTS "Doctors can view linked patients' meals" ON public.meals;
CREATE POLICY "Doctors can view linked patients' meals"
  ON public.meals FOR SELECT TO authenticated
  USING (public.is_doctor_of(user_id::text));

DROP POLICY IF EXISTS "Doctors can view linked patients' limits" ON public.nutrient_limits;
CREATE POLICY "Doctors can view linked patients' limits"
  ON public.nutrient_limits FOR SELECT TO authenticated
  USING (public.is_doctor_of(user_id::text));

DROP POLICY IF EXISTS "Doctors can view linked patients' meal images" ON storage.objects;
CREATE POLICY "Doctors can view linked patients' meal images"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'meal-images' AND public.is_doctor_of((storage.foldername(name))[1]));

-- 6. DOCTOR WRITE ACCESS to linked (subscribed) patients' limits
--    (from migration 2026-12-16-doctor-edit-limits)
-- 6a. WRITE RULES for doctors (reading was already allowed in 2026-12-15).
GRANT INSERT, UPDATE, DELETE ON public.nutrient_limits TO authenticated;

DROP POLICY IF EXISTS "Doctors can add linked patients' limits" ON public.nutrient_limits;
CREATE POLICY "Doctors can add linked patients' limits"
  ON public.nutrient_limits FOR INSERT TO authenticated
  WITH CHECK (public.is_doctor_of(user_id::text));

DROP POLICY IF EXISTS "Doctors can change linked patients' limits" ON public.nutrient_limits;
CREATE POLICY "Doctors can change linked patients' limits"
  ON public.nutrient_limits FOR UPDATE TO authenticated
  USING (public.is_doctor_of(user_id::text))
  WITH CHECK (public.is_doctor_of(user_id::text));

DROP POLICY IF EXISTS "Doctors can remove linked patients' limits" ON public.nutrient_limits;
CREATE POLICY "Doctors can remove linked patients' limits"
  ON public.nutrient_limits FOR DELETE TO authenticated
  USING (public.is_doctor_of(user_id::text));

-- 2. WHO + WHEN are filled in by the database, so they cannot be faked.
--    (Edits you make by hand in the dashboard have no signed-in user, so the
--    existing set_by value is kept.)
CREATE OR REPLACE FUNCTION public.stamp_nutrient_limit()
RETURNS TRIGGER AS $$
BEGIN
  NEW.set_by := COALESCE(auth.uid(), NEW.set_by);
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS stamp_nutrient_limit ON public.nutrient_limits;
CREATE TRIGGER stamp_nutrient_limit
  BEFORE INSERT OR UPDATE ON public.nutrient_limits
  FOR EACH ROW EXECUTE FUNCTION public.stamp_nutrient_limit();

-- ==============================================================================
-- DOCTOR <-> PATIENT CHAT (from migration 2026-12-17-doctor-patient-chat)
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

-- ==============================================================================
-- CHAT PINNED NOTE (from migration 2026-12-18-chat-pinned-note)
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
