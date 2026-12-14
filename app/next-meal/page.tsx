'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Heart, Info, RefreshCw, Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Mascot } from '@/components/mascot/Mascot';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import { DataLayer } from '@/lib/data-layer';
import type { Meal } from '@/lib/mock-data';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import {
  suggestMeals,
  type DayAmount,
  type FavouriteDish,
  type MainMeal,
  type SuggestedDish,
} from '@/lib/ai/meal-suggester';
import {
  TRACKED_NUTRIENTS,
  extractNutrientMap,
  getPresentNutrients,
  normalizeTrackedKeys,
  sumNutrientMaps,
  type NutrientLimit,
} from '@/lib/nutrition/nutrients';

const MEALS: MainMeal[] = ['breakfast', 'lunch', 'dinner'];
/** Usual hour of each meal, used when someone plans a meal for later today */
const MEAL_HOUR: Record<MainMeal, number> = { breakfast: 7, lunch: 12, dinner: 18 };
const HISTORY_DAYS = 90;
const SUGGESTION_COMPONENT_ID = 'ai-suggestion';

function getCurrentMeal(): MainMeal {
  const hour = new Date().getHours();
  if (hour >= 4 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  return 'dinner';
}

const normalize = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/** True when every food in the meal was eaten in exactly the recommended amount. */
function followedFully(meal: Meal): boolean {
  const foods = meal.components ?? [];
  return (
    meal.status === 'intake_confirmed' &&
    foods.length > 0 &&
    foods.every((c) => c.actualIntakePercent !== undefined && c.actualIntakePercent === (c.recommendedIntakePercent ?? 100))
  );
}

/** Learns from past meals: dishes followed 100%, and dishes eaten most. Most frequent first. */
function readHistory(meals: Meal[]): { favourites: FavouriteDish[]; oftenEaten: string[] } {
  const since = Date.now() - HISTORY_DAYS * 24 * 60 * 60 * 1000;
  const recent = meals
    .filter((m) => m.status !== 'pending_intake' && new Date(m.logged_at).getTime() >= since)
    .sort((a, b) => new Date(b.logged_at).getTime() - new Date(a.logged_at).getTime());

  const groupByCount = (list: Meal[]) => {
    const groups = new Map<string, { latest: Meal; count: number }>();
    for (const meal of list) {
      const key = normalize(meal.title);
      const group = groups.get(key);
      if (group) group.count += 1;
      else groups.set(key, { latest: meal, count: 1 });
    }
    return [...groups.values()].sort((a, b) => b.count - a.count).map((g) => g.latest);
  };

  return {
    favourites: groupByCount(recent.filter((m) => followedFully(m) && m.calories >= 50)).map((m) => ({
      title: m.title,
      // Saved suggestions keep their portion and ingredients in the note; scans list their foods
      details:
        m.components?.[0]?.id === SUGGESTION_COMPONENT_ID
          ? m.friendly_note
          : (m.components ?? [])
              .map((c) => c.userConfirmedName || c.name)
              .filter((name) => normalize(name) !== normalize(m.title))
              .join(', '),
      nutrients: extractNutrientMap(m),
    })),
    oftenEaten: groupByCount(recent).map((m) => m.title).slice(0, 10),
  };
}

interface DayData {
  meals: Meal[];
  limits: Record<string, NutrientLimit>;
  trackedKeys: string[];
}

/** Suggests the next meal with AI, from what is left today and what this person likes and follows. */
export default function NextMealPage() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const [data, setData] = useState<DayData | null>(null);
  const [mealType, setMealType] = useState<MainMeal>(getCurrentMeal);
  const [dishes, setDishes] = useState<SuggestedDish[] | null>(null);
  const [shownTitles, setShownTitles] = useState<string[]>([]);
  const [isAsking, setIsAsking] = useState(false);
  const [aiFailed, setAiFailed] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [savingTitle, setSavingTitle] = useState<string | null>(null);
  const [failedTitle, setFailedTitle] = useState<string | null>(null);
  const [savedTitle, setSavedTitle] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const step = await DataLayer.getEntryStep();
      if (cancelled) return;
      if (step) {
        router.replace(`/${step}`);
        return;
      }
      const [profile, limits, meals] = await Promise.all([
        DataLayer.getProfile(),
        DataLayer.getNutrientLimits(),
        DataLayer.getMeals(),
      ]);
      if (!cancelled) setData({ meals, limits, trackedKeys: normalizeTrackedKeys(profile.tracked_nutrients) });
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-56 rounded-xl bg-stone-200 animate-pulse" />
        <div className="h-48 rounded-3xl bg-stone-100 animate-pulse" />
      </div>
    );
  }

  const todayMeals = DataLayer.filterMealsByDate(data.meals, new Date());
  const unconfirmed = todayMeals.filter((m) => m.status === 'pending_intake');
  // Meals not confirmed yet count in full, so "left today" never looks safer than it is
  const eatenToday = sumNutrientMaps(todayMeals);

  const rows = TRACKED_NUTRIENTS.flatMap((def) => {
    const limit = data.limits[def.key];
    if (!limit || !(limit.source === 'doctor' || data.trackedKeys.includes(def.key))) return [];
    // A doctor who sets potassium may be protecting the kidneys, so it is never treated as a target to reach
    const isMax = limit.kind === 'limit' || (def.key === 'potassium_mg' && limit.source === 'doctor');
    const eaten = eatenToday[def.key] ?? 0;
    return [
      {
        key: def.key,
        label: language === 'th' ? def.labelTh : def.labelEn,
        unit: language === 'th' ? def.unitTh : def.unitEn,
        daily: limit.amount,
        eaten,
        left: limit.amount - eaten,
        isMax,
      },
    ];
  });

  const fill = (template: string, values: Record<string, string | number>) =>
    Object.entries(values).reduce(
      (text, [key, value]) => text.replace(`{${key}}`, typeof value === 'number' ? Math.round(value).toLocaleString() : value),
      template
    );

  const statusText = (row: (typeof rows)[number]) => {
    const template = row.isMax
      ? row.left >= 0
        ? t.nextMeal.left
        : t.nextMeal.over
      : row.left > 0
        ? t.nextMeal.toGo
        : t.nextMeal.goalReached;
    return fill(template, { amount: Math.abs(row.left), unit: row.unit });
  };

  // The reason comes from the person's own numbers: the limit with the least room left
  const tightest = rows.filter((r) => r.isMax).sort((a, b) => a.left / a.daily - b.left / b.daily)[0];
  const reasonFor = (dish: SuggestedDish) => {
    if (!tightest) return '';
    return fill(tightest.left >= 0 ? t.nextMeal.reasonLeft : t.nextMeal.reasonOver, {
      nutrient: tightest.label,
      left: Math.abs(tightest.left),
      unit: tightest.unit,
      dish: dish.nutrients[tightest.key] ?? 0,
      dishUnit: tightest.unit,
    });
  };

  const resetSuggestions = () => {
    setDishes(null);
    setShownTitles([]);
    setHasError(false);
    setFailedTitle(null);
  };

  const handleSuggest = async () => {
    setIsAsking(true);
    setHasError(false);
    setFailedTitle(null);
    try {
      const amounts: DayAmount[] = rows.map((r) => ({
        key: r.key,
        daily: r.daily,
        eaten: r.eaten,
        kind: r.isMax ? 'max' : 'goal',
      }));
      const result = await suggestMeals({
        language,
        mealType,
        amounts,
        ...readHistory(data.meals),
        exclude: [...todayMeals.map((m) => m.title), ...shownTitles],
      });
      if ('error' in result) {
        router.replace('/login');
        return;
      }
      setDishes(result.dishes);
      setAiFailed(result.aiFailed);
      // "Show other dishes" skips these; when nothing is left to show, start over
      setShownTitles(result.dishes.length > 0 ? [...shownTitles, ...result.dishes.map((d) => d.title)] : []);
    } catch (err) {
      console.error('Could not suggest a meal:', err);
      setHasError(true);
    } finally {
      setIsAsking(false);
    }
  };

  const handleChoose = async (dish: SuggestedDish) => {
    setSavingTitle(dish.title);
    setFailedTitle(null);
    const now = new Date();
    const usualTime = new Date(now);
    usualTime.setHours(MEAL_HOUR[mealType], 0, 0, 0);
    const mealTime = usualTime > now ? usualTime : now;
    const core = {
      calories: dish.nutrients.calories ?? 0,
      sodium_mg: dish.nutrients.sodium_mg ?? 0,
      carbs_g: dish.nutrients.carbs_g ?? 0,
      protein_g: dish.nutrients.protein_g ?? 0,
    };
    const saved = await DataLayer
      .logMeal({
        title: dish.title,
        meal_type: mealType,
        image_url: '',
        portion_score: 9,
        ...core,
        nutrients: dish.nutrients,
        estimated_nutrients: dish.nutrients,
        friendly_note: dish.details,
        logged_at: mealTime.toISOString(),
        status: 'pending_intake',
        // One food at 100% recommended, so eating all of it counts as following the suggestion
        components: [
          {
            id: SUGGESTION_COMPONENT_ID,
            name: dish.title,
            category: 'carbs',
            confidence: 'medium',
            detectedRatio: 100,
            recommendedIntakePercent: 100,
            ...core,
            nutrients: dish.nutrients,
          },
        ],
      })
      .catch(() => null);
    if (!saved) {
      setSavingTitle(null);
      setFailedTitle(dish.title);
      return;
    }
    setData({ ...data, meals: [saved, ...data.meals] });
    setSavingTitle(null);
    setSavedTitle(dish.title);
    resetSuggestions();
  };

  const sourceLabel = {
    favourite: t.nextMeal.sourceFavourite,
    ai: t.nextMeal.sourceAi,
    general: t.nextMeal.sourceGeneral,
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-fadeIn">
      <header>
        <h1 className="text-2xl sm:text-3xl font-black text-stone-900">{t.nextMeal.title}</h1>
        <p className="text-base text-stone-600 mt-1">{t.nextMeal.subtitle}</p>
      </header>

      {/* What is left today */}
      <Card variant="white" className="p-5 space-y-4">
        <h2 className="text-lg font-black text-stone-900">{t.nextMeal.leftTodayTitle}</h2>
        <ul className="space-y-4">
          {rows.map((row) => (
            <li key={row.key} className="space-y-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="text-base font-bold text-stone-900">{row.label}</span>
                <span className={`text-base font-bold ${row.isMax && row.left < 0 ? 'text-rose-700' : 'text-stone-700'}`}>
                  {statusText(row)}
                </span>
              </div>
              <ProgressBar
                current={row.eaten}
                max={row.daily}
                autoStatusColor={row.isMax}
                color="mint"
                size="md"
                showValues={false}
              />
            </li>
          ))}
        </ul>
        {unconfirmed.length > 0 && (
          <p className="flex items-start gap-2 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-2xl p-3">
            <Info className="w-5 h-5 shrink-0" />
            {fill(t.nextMeal.includesUnconfirmed, { count: unconfirmed.length })}
          </p>
        )}
      </Card>

      {/* Which meal, then the one big button */}
      <section className="space-y-3">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-stone-100" role="group" aria-label={t.nextMeal.whichMeal}>
          {MEALS.map((meal) => (
            <button
              key={meal}
              type="button"
              disabled={isAsking}
              aria-pressed={mealType === meal}
              onClick={() => {
                setMealType(meal);
                resetSuggestions();
              }}
              className={`min-h-[48px] rounded-xl text-base font-bold cursor-pointer ${
                mealType === meal ? 'bg-white text-emerald-800 shadow-sm' : 'text-stone-600'
              }`}
            >
              {t.camera.meals[meal]}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={isAsking}
          onClick={handleSuggest}
          className="w-full min-h-[60px] px-5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-lg font-black flex items-center justify-center gap-2 disabled:opacity-70 cursor-pointer"
        >
          {isAsking ? <RefreshCw className="w-6 h-6 animate-spin" /> : <Sparkles className="w-6 h-6" />}
          {isAsking ? t.nextMeal.asking : dishes ? t.nextMeal.suggestOthers : t.nextMeal.suggestBtn}
        </button>
        <p className="text-sm text-stone-600">{t.nextMeal.privacyNote}</p>
        {hasError && (
          <p role="alert" className="p-3 rounded-2xl bg-rose-50 text-rose-800 text-base font-semibold">
            {t.nextMeal.error}
          </p>
        )}
      </section>

      {dishes && !isAsking && (
        <section className="space-y-4" aria-live="polite">
          <p className="flex items-start gap-2 text-base text-amber-950 bg-amber-50 border border-amber-200 rounded-2xl p-3">
            <Info className="w-5 h-5 shrink-0 mt-0.5" />
            {t.nextMeal.estimateNote}
          </p>
          {aiFailed && <p className="text-base font-semibold text-stone-700">{t.nextMeal.aiFailed}</p>}
          {dishes.length === 0 && (
            <Card variant="white" className="p-5 text-base text-stone-700">
              {t.nextMeal.noDishes}
            </Card>
          )}

          {dishes.map((dish) => (
            <Card
              key={dish.title}
              variant="white"
              className={`p-5 space-y-3 ${dish.source === 'favourite' ? 'border-2 border-rose-300' : ''}`}
            >
              <span
                className={`inline-flex items-center gap-1.5 text-sm font-bold px-3 py-1 rounded-full border ${
                  dish.source === 'favourite'
                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                    : dish.source === 'ai'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-stone-50 text-stone-700 border-stone-200'
                }`}
              >
                {dish.source === 'favourite' && <Heart className="w-4 h-4" />}
                {sourceLabel[dish.source]}
              </span>
              <h3 className="text-xl font-black text-stone-900">{dish.title}</h3>
              {dish.details && <p className="text-base text-stone-700">{dish.details}</p>}
              <div className="flex flex-wrap gap-1.5">
                {getPresentNutrients(
                  { nutrients: dish.nutrients },
                  { language, context: 'report', includeZero: true, keys: rows.map((r) => r.key) }
                ).map((n) => (
                  <span key={n.def.key} className={`px-2.5 py-1 rounded-lg border text-sm font-semibold ${n.def.badgeClass}`}>
                    {n.label} ~{n.value} {n.unit}
                  </span>
                ))}
              </div>
              <p className="text-base text-stone-800">{reasonFor(dish)}</p>
              <button
                type="button"
                disabled={savingTitle !== null}
                onClick={() => handleChoose(dish)}
                className="w-full min-h-[52px] rounded-2xl border-2 border-emerald-700 text-emerald-800 hover:bg-emerald-50 text-lg font-bold disabled:opacity-60 cursor-pointer"
              >
                {savingTitle === dish.title ? t.common.loading : t.nextMeal.chooseThisMeal}
              </button>
              {failedTitle === dish.title && (
                <p role="alert" className="p-3 rounded-2xl bg-rose-50 text-rose-800 text-base font-semibold">
                  {t.common.saveFailed}
                </p>
              )}
            </Card>
          ))}
        </section>
      )}

      <ResponsiveSheet isOpen={savedTitle !== null} onClose={() => setSavedTitle(null)} title={t.nextMeal.savedTitle}>
        <div className="text-center py-2 space-y-4">
          <div className="flex justify-center">
            <Mascot expression="happy" size="md" />
          </div>
          <p className="text-xl font-black text-stone-900 flex items-center justify-center gap-2">
            <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0" /> {savedTitle}
          </p>
          <p className="text-base text-stone-700">{t.nextMeal.savedDesc}</p>
          <button
            type="button"
            onClick={() => router.push('/home?me=1')}
            className="w-full min-h-[52px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-lg font-bold cursor-pointer"
          >
            {t.nextMeal.goHome}
          </button>
        </div>
      </ResponsiveSheet>
    </div>
  );
}
