'use client';

import { useEffect, useState } from 'react';
import { DataLayer } from '@/lib/data-layer';
import type { Profile } from '@/lib/mock-data';
import { DEFAULT_TRACKED_NUTRIENT_KEYS, normalizeTrackedKeys } from './nutrients';

/**
 * The nutrient keys the current user chose to track (Profile > Nutrients I track).
 * Updates live when the profile changes anywhere in the app.
 */
export function useTrackedNutrients(): string[] {
  const [keys, setKeys] = useState<string[]>(DEFAULT_TRACKED_NUTRIENT_KEYS);

  useEffect(() => {
    let cancelled = false;
    DataLayer.getProfile().then((profile) => {
      if (!cancelled) setKeys(normalizeTrackedKeys(profile.tracked_nutrients));
    });

    const handleProfileUpdate = (event: Event) => {
      const profile = (event as CustomEvent<Profile>).detail;
      if (profile) setKeys(normalizeTrackedKeys(profile.tracked_nutrients));
    };
    window.addEventListener('plate_pal_profile_update', handleProfileUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener('plate_pal_profile_update', handleProfileUpdate);
    };
  }, []);

  return keys;
}
