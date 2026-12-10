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
  /**
   * Core nutrients have always been estimated, so a missing value means 0.
   * Non-core nutrients were added later: a missing value means "not estimated"
   * (e.g. meals scanned before they existed) and is hidden instead of shown as 0.
   */
  core?: boolean;
  /**
   * General daily guideline for an adult on ~2,000 kcal (free plan). 'limit' = stay under it
   * (bar turns amber/red as you approach it); 'goal' = try to reach it.
   * On a subscription plan, a doctor-set amount replaces this (see resolveNutrientLimits).
   */
  dailyGuide?: { amount: number; kind: 'limit' | 'goal' };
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
    dailyGuide: { amount: 2000, kind: 'limit' },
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
    core: true,
  },
  {
    key: 'protein_g',
    dailyGuide: { amount: 90, kind: 'goal' },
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
    core: true,
  },
  {
    key: 'carbs_g',
    dailyGuide: { amount: 175, kind: 'limit' },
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
    core: true,
  },
  {
    key: 'sodium_mg',
    dailyGuide: { amount: 1800, kind: 'limit' },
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
    core: true,
  },
  // Optional nutrients a user can choose to track (Profile > Nutrients I track).
  {
    key: 'fat_g',
    dailyGuide: { amount: 65, kind: 'limit' },
    labelEn: 'Fat',
    labelTh: 'ไขมัน',
    unitEn: 'g',
    unitTh: 'g',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    tagClass: 'bg-rose-100/90 text-rose-900',
    presenceThreshold: 1,
    bubbleTagThreshold: 3,
    showInBubbleTag: true,
    showInFoodBadges: true,
    showInReport: true,
  },
  {
    key: 'saturated_fat_g',
    dailyGuide: { amount: 20, kind: 'limit' },
    labelEn: 'Saturated fat',
    labelTh: 'ไขมันอิ่มตัว',
    unitEn: 'g',
    unitTh: 'g',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
    tagClass: 'bg-red-100/90 text-red-900',
    presenceThreshold: 1,
    bubbleTagThreshold: 3,
    showInBubbleTag: false,
    showInFoodBadges: true,
    showInReport: true,
  },
  {
    key: 'sugar_g',
    dailyGuide: { amount: 24, kind: 'limit' },
    labelEn: 'Sugar',
    labelTh: 'น้ำตาล',
    unitEn: 'g',
    unitTh: 'g',
    badgeClass: 'bg-pink-50 text-pink-800 border-pink-200',
    tagClass: 'bg-pink-100/90 text-pink-900',
    presenceThreshold: 1,
    bubbleTagThreshold: 3,
    showInBubbleTag: true,
    showInFoodBadges: true,
    showInReport: true,
  },
  {
    key: 'fiber_g',
    dailyGuide: { amount: 25, kind: 'goal' },
    labelEn: 'Fiber',
    labelTh: 'ใยอาหาร',
    unitEn: 'g',
    unitTh: 'g',
    badgeClass: 'bg-lime-50 text-lime-800 border-lime-200',
    tagClass: 'bg-lime-100/90 text-lime-900',
    presenceThreshold: 1,
    bubbleTagThreshold: 2,
    showInBubbleTag: true,
    showInFoodBadges: true,
    showInReport: true,
  },
  {
    key: 'cholesterol_mg',
    dailyGuide: { amount: 300, kind: 'limit' },
    labelEn: 'Cholesterol',
    labelTh: 'คอเลสเตอรอล',
    unitEn: 'mg',
    unitTh: 'mg',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
    tagClass: 'bg-purple-100/90 text-purple-900',
    presenceThreshold: 1,
    bubbleTagThreshold: 20,
    showInBubbleTag: false,
    showInFoodBadges: true,
    showInReport: true,
  },
  {
    key: 'potassium_mg',
    dailyGuide: { amount: 3500, kind: 'goal' },
    labelEn: 'Potassium',
    labelTh: 'โพแทสเซียม',
    unitEn: 'mg',
    unitTh: 'mg',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    tagClass: 'bg-indigo-100/90 text-indigo-900',
    presenceThreshold: 1,
    bubbleTagThreshold: 50,
    showInBubbleTag: false,
    showInFoodBadges: true,
    showInReport: true,
  },
];

/** Nutrients every account tracks until the user changes it. Calories is always tracked. */
export const DEFAULT_TRACKED_NUTRIENT_KEYS: string[] = TRACKED_NUTRIENTS.filter((d) => d.core).map((d) => d.key);

/** Cleans a saved tracked-nutrient list: drops unknown keys, always includes calories, keeps registry order. */
export function normalizeTrackedKeys(keys: readonly string[] | null | undefined): string[] {
  const chosen = new Set(keys && keys.length > 0 ? keys : DEFAULT_TRACKED_NUTRIENT_KEYS);
  chosen.add('calories');
  return TRACKED_NUTRIENTS.filter((d) => chosen.has(d.key)).map((d) => d.key);
}

/** Who decided a nutrient's daily amount. */
export type LimitSource = 'guideline' | 'doctor';

/** The daily amount a user is measured against for one nutrient. */
export interface NutrientLimit {
  key: string;
  amount: number;
  kind: 'limit' | 'goal';
  source: LimitSource;
}

export type UserPlan = 'free' | 'subscription';

/**
 * Works out every nutrient's daily amount for a user.
 * Free plan: always the general guideline. Subscription: a doctor-set amount wins where one exists.
 */
export function resolveNutrientLimits(
  plan: UserPlan,
  doctorAmounts: Record<string, number> = {}
): Record<string, NutrientLimit> {
  const result: Record<string, NutrientLimit> = {};
  for (const def of TRACKED_NUTRIENTS) {
    if (!def.dailyGuide) continue;
    const doctorAmount = plan === 'subscription' ? doctorAmounts[def.key] : undefined;
    const useDoctor = typeof doctorAmount === 'number' && Number.isFinite(doctorAmount) && doctorAmount > 0;
    result[def.key] = {
      key: def.key,
      amount: useDoctor ? doctorAmount : def.dailyGuide.amount,
      kind: def.dailyGuide.kind,
      source: useDoctor ? 'doctor' : 'guideline',
    };
  }
  return result;
}

/** Guideline limits, used for guests and before a user's own limits have loaded. */
export const GUIDELINE_LIMITS = resolveNutrientLimits('free');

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
    } else if (result[def.key] === undefined && def.core) {
      // Only core nutrients default to 0; a missing optional nutrient stays "not estimated".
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
    if (def.core) totals[def.key] = 0;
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
    /** Only return these nutrient keys (the user's tracked list). Omit to allow all. */
    keys?: readonly string[];
  } = {}
): PresentNutrient[] {
  const { language = 'en', context = 'foodBadge', includeZero = false, keys } = options;
  const map = extractNutrientMap(source);
  const allowed = keys ? new Set(keys) : null;
  const isAllowed = (def: NutrientDefinition) => !allowed || allowed.has(def.key);

  const items: PresentNutrient[] = [];
  for (const def of TRACKED_NUTRIENTS) {
    if (!isAllowed(def)) continue;
    if (context === 'bubbleTag' && !def.showInBubbleTag) continue;
    if (context === 'foodBadge' && !def.showInFoodBadges) continue;
    if (context === 'report' && !def.showInReport) continue;
    // A nutrient that was never estimated for this food is hidden, never shown as 0.
    if (map[def.key] === undefined) continue;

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
      if (!isAllowed(def) || !def.showInBubbleTag) continue;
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
