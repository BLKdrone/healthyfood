'use client';

import { useEffect, useState } from 'react';
import { DataLayer } from '@/lib/data-layer';
import { GUIDELINE_LIMITS, type NutrientLimit } from './nutrients';

/**
 * Every nutrient's daily amount for the current user (general guideline, or doctor-set on a subscription).
 * Starts with the guideline and reloads whenever the profile changes.
 */
export function useNutrientLimits(): Record<string, NutrientLimit> {
  const [limits, setLimits] = useState<Record<string, NutrientLimit>>(GUIDELINE_LIMITS);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      DataLayer.getNutrientLimits().then((next) => {
        if (!cancelled) setLimits(next);
      });
    };
    load();
    window.addEventListener('plate_pal_profile_update', load);
    return () => {
      cancelled = true;
      window.removeEventListener('plate_pal_profile_update', load);
    };
  }, []);

  return limits;
}
