-- ==============================================================================
-- Plate Pal: saved AI scan + private meal photos (2026-12-12)
-- Paste this whole file into Supabase Dashboard > SQL Editor and press Run.
-- Safe to run more than once. It does not delete any meals or photos.
-- ==============================================================================

-- 1. MEALS: remember where the plate/bowl was in the photo.
--    (Each food's outline is saved inside the existing `components` column.)
ALTER TABLE public.meals
  ADD COLUMN IF NOT EXISTS plate JSONB;

-- 2. PHOTO STORAGE: make the meal-images bucket private.
--    Photos can then only be opened through short-lived links the app creates
--    for the signed-in owner. Old public photo links stop working; the app
--    converts them automatically.
INSERT INTO storage.buckets (id, name, public)
VALUES ('meal-images', 'meal-images', false)
ON CONFLICT (id) DO UPDATE SET public = false;

-- 3. PHOTO RULES: each user may only upload, view and delete photos inside
--    their own folder (the folder name is their user id).
DROP POLICY IF EXISTS "Users can upload own meal images" ON storage.objects;
CREATE POLICY "Users can upload own meal images"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'meal-images' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Users can view own meal images" ON storage.objects;
CREATE POLICY "Users can view own meal images"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'meal-images' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Users can delete own meal images" ON storage.objects;
CREATE POLICY "Users can delete own meal images"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'meal-images' AND (storage.foldername(name))[1] = auth.uid()::text);

-- 4. CHECK: list every rule on photo storage. Only the three rules above should
--    mention meal-images. If an older rule lets "public" or "anon" read
--    meal-images, tell Claude before deleting anything.
SELECT policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'storage' AND tablename = 'objects';
