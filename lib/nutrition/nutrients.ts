import type { Language } from '@/lib/i18n/types';

export type NutrientKey = 'calories' | 'protein_g' | 'carbs_g' | 'sodium_mg' | (string & {});

export interface NutrientDefinition {
  key: NutrientKey;
  labelEn: string;
  labelTh: string;
  unitEn: string;
  unitTh: string;
  badgeClass: string;
  tagClass: string;
  /** Minimum amount required before showing this nutrient as present on a food item */
  presenceThreshold: number;
  /** Minimum amount required before showing this nutrient tag on compact floating photo bubbles */
  bubbleTagThreshold: number;
  /** Whether to include in compact floating photo bubble nutrient tags (typically macros/sodium, not calories) */
  showInBubbleTag: boolean;
  /** Whether to render as an exact-amount badge on food cards */
  showInFoodBadges: boolean;
  /** Whether to include in the Meal Result Report summary grid */
  showInReport: boolean;
}

/**
 * Central extensible nutrient registry.
 * Starts with the currently tracked nutrients (`calories`, `protein_g`, `carbs_g`, `sodium_mg`).
 * To add future nutrients (e.g. `fat_g`, `fiber_g`, `sugar_g`), append a new definition here
 * and include the key in the AI analysis schema/prompt.
 */
export const TRACKED_NUTRIENTS: NutrientDefinition[] = [
  {
    key: 'calories',
    labelEn: 'Calories',
    labelTh: 'พลังงาน',
    unitEn: 'kcal',
    unitTh: 'kcal',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    tagClass: 'bg-orange-100/90 text-orange-900',
    presenceThreshold: 1,
    bubbleTagThreshold: 1,
    showInBubbleTag: false,
    showInFoodBadges: true,
    showInReport: true,
  },
  {
    key: 'protein_g',
    labelEn: 'Protein',
    labelTh: 'โปรตีน',
    unitEn: 'g',
    unitTh: 'g',
    badgeClass: 'bg-sky-50 text-sky-900 border-sky-200',
    tagClass: 'bg-sky-100/90 text-sky-900',
    presenceThreshold: 1,
    bubbleTagThreshold: 3,
    showInBubbleTag: true,
    showInFoodBadges: true,
    showInReport: true,
  },
  {
    key: 'carbs_g',
    labelEn: 'Carbs',
    labelTh: 'คาร์บ',
    unitEn: 'g',
    unitTh: 'g',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
    tagClass: 'bg-amber-100/90 text-amber-900',
    presenceThreshold: 1,
    bubbleTagThreshold: 3,
    showInBubbleTag: true,
    showInFoodBadges: true,
    showInReport: true,
  },
  {
    key: 'sodium_mg',
    labelEn: 'Sodium',
    labelTh: 'โซเดียม',
    unitEn: 'mg',
    unitTh: 'mg',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    tagClass: 'bg-emerald-100/90 text-emerald-900',
    presenceThreshold: 1,
    bubbleTagThreshold: 50,
    showInBubbleTag: true,
    showInFoodBadges: true,
    showInReport: true,
  },
];

export interface NutrientSource {
  calories?: number;
  protein_g?: number;
  carbs_g?: number;
  sodium_mg?: number;
  nutrients?: Record<string, number>;
}

/** Extracts a normalized Record<string, number> containing all tracked nutrient keys from any food/meal object. */
export function extractNutrientMap(source?: NutrientSource | null): Record<string, number> {
  const result: Record<string, number> = {};
  if (!source) return result;

  if (source.nutrients) {
    for (const [key, val] of Object.entries(source.nutrients)) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        result[key] = Math.max(0, Math.round(val));
      }
    }
  }

  for (const def of TRACKED_NUTRIENTS) {
    const directVal = (source as Record<string, unknown>)[def.key];
    if (typeof directVal === 'number' && Number.isFinite(directVal)) {
      result[def.key] = Math.max(0, Math.round(directVal));
    } else if (result[def.key] === undefined) {
      result[def.key] = 0;
    }
  }

  return result;
}

/** Scales every nutrient in a source object by a multiplier (e.g. slider ratio change or intake %). */
export function scaleNutrientMap(source: NutrientSource | null | undefined, factor: number): Record<string, number> {
  const base = extractNutrientMap(source);
  const scaled: Record<string, number> = {};
  for (const [key, val] of Object.entries(base)) {
    const next = Math.round(val * factor);
    scaled[key] = Math.max(0, next);
  }
  return scaled;
}

/** Sums all tracked and custom nutrient keys across multiple food zones or components. */
export function sumNutrientMaps(items: Array<NutrientSource | null | undefined>): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const def of TRACKED_NUTRIENTS) {
    totals[def.key] = 0;
  }

  for (const item of items) {
    const map = extractNutrientMap(item);
    for (const [key, val] of Object.entries(map)) {
      totals[key] = (totals[key] || 0) + val;
    }
  }

  return totals;
}

export interface PresentNutrient {
  def: NutrientDefinition;
  value: number;
  label: string;
  unit: string;
}

/**
 * Returns the tracked nutrients present in a food item or meal, filtered by context
 * (floating bubble tag vs per-food card badge vs summary report).
 */
export function getPresentNutrients(
  source: NutrientSource | null | undefined,
  options: {
    language?: Language;
    context?: 'bubbleTag' | 'foodBadge' | 'report';
    includeZero?: boolean;
  } = {}
): PresentNutrient[] {
  const { language = 'en', context = 'foodBadge', includeZero = false } = options;
  const map = extractNutrientMap(source);

  const items: PresentNutrient[] = [];
  for (const def of TRACKED_NUTRIENTS) {
    if (context === 'bubbleTag' && !def.showInBubbleTag) continue;
    if (context === 'foodBadge' && !def.showInFoodBadges) continue;
    if (context === 'report' && !def.showInReport) continue;

    const value = map[def.key] ?? 0;
    const threshold = context === 'bubbleTag' ? def.bubbleTagThreshold : def.presenceThreshold;
    if (!includeZero && value < threshold) continue;

    items.push({
      def,
      value,
      label: language === 'th' ? def.labelTh : def.labelEn,
      unit: language === 'th' ? def.unitTh : def.unitEn,
    });
  }

  // Fallback for bubble tags if every tag fell below bubbleTagThreshold
  if (context === 'bubbleTag' && items.length === 0) {
    for (const def of TRACKED_NUTRIENTS) {
      if (!def.showInBubbleTag) continue;
      const value = map[def.key] ?? 0;
      if (value > 0) {
        items.push({
          def,
          value,
          label: language === 'th' ? def.labelTh : def.labelEn,
          unit: language === 'th' ? def.unitTh : def.unitEn,
        });
      }
    }
  }

  return items;
}
