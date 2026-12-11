import type { Meal } from '@/lib/mock-data';
import { TRACKED_NUTRIENTS, sumNutrientMaps, type NutrientLimit } from './nutrients';

/**
 * Overall summary of a period (last 7 or 30 days), calculated from saved meals only (no AI).
 * Used by the patient's "My summary" page and the doctor's patient page, so both see the same numbers.
 *
 * Averages only count "logged days" (days with at least one confirmed meal), so a day
 * without data never drags an average down; `loggedDays` says how complete the data is.
 */

export type SummaryPeriod = 7 | 30;

export interface SummaryDay {
  dateKey: string;
  date: Date;
  /** At least one meal with confirmed intake */
  logged: boolean;
  totals: Record<string, number>;
}

export interface NutrientSummary {
  key: string;
  limit: NutrientLimit;
  /** One value per day of the period; null = not logged, or this nutrient was not estimated */
  values: (number | null)[];
  /** Days with a value (logged and estimated) */
  daysWithData: number;
  average: number | null;
  /** Limits: days above the amount. Goals: days that reached it. */
  daysOver: number;
  daysReached: number;
}

export type Highlight =
  | { type: 'over'; tone: 'warning'; key: string; count: number; days: number }
  | { type: 'goalMissed'; tone: 'warning'; key: string; count: number; days: number }
  | { type: 'goalAll'; tone: 'good'; key: string }
  | { type: 'allWithin'; tone: 'good' }
  | { type: 'veggieLow'; tone: 'warning'; pct: number }
  | { type: 'veggieGood'; tone: 'good'; pct: number };

export interface MealSummary {
  period: SummaryPeriod;
  days: SummaryDay[];
  loggedDays: number;
  mealsLogged: number;
  mealsConfirmed: number;
  avgPortionScore: number | null;
  /** Foods with a recorded intake, and how many of them were eaten above the AI recommendation */
  foodsCompared: number;
  foodsAboveRecommendation: number;
  /** Average % of the plate that was vegetables (target 50%) */
  veggieShare: number | null;
  nutrients: NutrientSummary[];
  highlights: Highlight[];
}

const VEGGIE_TARGET = 50;

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const average = (values: number[]) =>
  values.length > 0 ? values.reduce((sum, v) => sum + v, 0) / values.length : null;

export function computeMealSummary(
  meals: Meal[],
  limits: Record<string, NutrientLimit>,
  trackedKeys: string[],
  period: SummaryPeriod,
  today: Date = new Date()
): MealSummary {
  // The period's days, oldest first, ending today
  const dayList: Date[] = [];
  for (let i = period - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    dayList.push(d);
  }
  const periodKeys = new Set(dayList.map(dateKey));

  const periodMeals = meals.filter((m) => {
    const d = new Date(m.logged_at);
    return !isNaN(d.getTime()) && periodKeys.has(dateKey(d));
  });
  const confirmedMeals = periodMeals.filter((m) => m.status !== 'pending_intake');

  const days: SummaryDay[] = dayList.map((date) => {
    const key = dateKey(date);
    const dayConfirmed = confirmedMeals.filter((m) => dateKey(new Date(m.logged_at)) === key);
    return { dateKey: key, date, logged: dayConfirmed.length > 0, totals: sumNutrientMaps(dayConfirmed) };
  });
  const loggedDays = days.filter((d) => d.logged).length;

  // Per tracked nutrient that has a daily amount
  const nutrients: NutrientSummary[] = TRACKED_NUTRIENTS.filter(
    (def) => trackedKeys.includes(def.key) && limits[def.key]
  ).map((def) => {
    const limit = limits[def.key];
    // Missing value on a logged day = not estimated (e.g. meals scanned before this nutrient existed)
    const values = days.map((d) => (d.logged && d.totals[def.key] !== undefined ? d.totals[def.key] : null));
    const present = values.filter((v): v is number => v !== null);
    return {
      key: def.key,
      limit,
      values,
      daysWithData: present.length,
      average: average(present),
      daysOver: present.filter((v) => v > limit.amount).length,
      daysReached: present.filter((v) => v >= limit.amount).length,
    };
  });

  // Portion score across all meals of the period
  const avgPortionScore = average(periodMeals.map((m) => m.portion_score).filter((s) => Number.isFinite(s)));

  // AI recommendation vs what was actually eaten, per food
  let foodsCompared = 0;
  let foodsAboveRecommendation = 0;
  for (const meal of confirmedMeals) {
    for (const c of meal.components ?? []) {
      if (c.actualIntakePercent === undefined) continue;
      foodsCompared++;
      if (c.actualIntakePercent > (c.recommendedIntakePercent ?? 100)) foodsAboveRecommendation++;
    }
  }

  // Veggie share of the plate, averaged over meals that have an AI plate breakdown
  const veggieShares = periodMeals
    .map((m) => {
      const comps = m.components ?? [];
      const total = comps.reduce((sum, c) => sum + (c.detectedRatio || 0), 0);
      if (total <= 0) return null;
      const veg = comps.filter((c) => c.category === 'veggies').reduce((sum, c) => sum + (c.detectedRatio || 0), 0);
      return (veg / total) * 100;
    })
    .filter((v): v is number => v !== null);
  const veggieShare = average(veggieShares);

  return {
    period,
    days,
    loggedDays,
    mealsLogged: periodMeals.length,
    mealsConfirmed: confirmedMeals.length,
    avgPortionScore,
    foodsCompared,
    foodsAboveRecommendation,
    veggieShare,
    nutrients,
    highlights: buildHighlights(nutrients, veggieShare, loggedDays),
  };
}

/** Up to 4 short highlights: biggest problems first, then wins. */
function buildHighlights(nutrients: NutrientSummary[], veggieShare: number | null, loggedDays: number): Highlight[] {
  if (loggedDays === 0) return [];
  const warnings: Highlight[] = [];
  const wins: Highlight[] = [];

  const limitRows = nutrients.filter((n) => n.limit.kind === 'limit' && n.key !== 'calories' && n.daysWithData > 0);
  limitRows
    .filter((n) => n.daysOver > 0)
    .sort((a, b) => b.daysOver / b.daysWithData - a.daysOver / a.daysWithData)
    .forEach((n) => warnings.push({ type: 'over', tone: 'warning', key: n.key, count: n.daysOver, days: n.daysWithData }));
  if (limitRows.length > 0 && limitRows.every((n) => n.daysOver === 0)) {
    wins.push({ type: 'allWithin', tone: 'good' });
  }

  for (const n of nutrients.filter((r) => r.limit.kind === 'goal' && r.daysWithData > 0)) {
    if (n.daysReached === n.daysWithData) {
      wins.push({ type: 'goalAll', tone: 'good', key: n.key });
    } else if (n.daysReached / n.daysWithData < 0.5) {
      warnings.push({ type: 'goalMissed', tone: 'warning', key: n.key, count: n.daysReached, days: n.daysWithData });
    }
  }

  if (veggieShare !== null) {
    const pct = Math.round(veggieShare);
    if (pct < VEGGIE_TARGET - 10) warnings.push({ type: 'veggieLow', tone: 'warning', pct });
    else if (pct >= VEGGIE_TARGET - 5) wins.push({ type: 'veggieGood', tone: 'good', pct });
  }

  return [...warnings, ...wins].slice(0, 4);
}
