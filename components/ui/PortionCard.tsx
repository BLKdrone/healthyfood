'use client';

import React, { useState, useMemo } from 'react';
import Image from 'next/image';
import { Card } from './Card';
import {
  Star,
  Flame,
  Sparkles,
  Trash2,
  Clock,
  CheckCircle,
  Sliders,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Bell,
  RotateCcw,
  Utensils,
  ScanSearch,
} from 'lucide-react';
import { MealScanViewer, mealHasAiScan, useMealImageUrl } from '@/components/meal/MealScanViewer';
import { fireConfetti } from '@/components/effects/Confetti';
import { DataLayer } from '@/lib/data-layer';
import { simulate30MinReminder } from '@/lib/notifications';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { extractNutrientMap, getPresentNutrients, scaleNutrientMap, sumNutrientMaps } from '@/lib/nutrition/nutrients';
import { useTrackedNutrients } from '@/lib/nutrition/useTrackedNutrients';
import type { Meal, FoodComponent } from '@/lib/mock-data';

interface PortionCardProps {
  meal: Meal;
  className?: string;
  onClick?: () => void;
  onDelete?: () => void;
  onIntakeUpdated?: (updatedMeal: Meal) => void;
  /** Doctor view: no editing, deleting or test buttons; shows recommended -> ate per food */
  readOnly?: boolean;
  /** Show these nutrients instead of the signed-in user's own tracked list (e.g. the patient's) */
  trackedNutrientKeys?: string[];
}

export function PortionCard({
  meal,
  className = '',
  onClick,
  onDelete,
  onIntakeUpdated,
  readOnly = false,
  trackedNutrientKeys,
}: PortionCardProps) {
  const { t, language } = useTranslation();
  const ownTrackedNutrients = useTrackedNutrients();
  const trackedNutrients = trackedNutrientKeys ?? ownTrackedNutrients;
  const isPending = meal.status === 'pending_intake';
  const [isTrackerOpen, setIsTrackerOpen] = useState<boolean>(isPending && !readOnly);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [saveFailed, setSaveFailed] = useState<boolean>(false);
  const [isScanOpen, setIsScanOpen] = useState<boolean>(false);
  // Private photos need a temporary signed link before they can be shown.
  const { url: imageUrl } = useMealImageUrl(meal.image_url);
  const canViewScan = mealHasAiScan(meal);

  // Initialize sliders at the recommended intake percentage (NOT 100%)
  const [sliderValues, setSliderValues] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    if (meal.components && meal.components.length > 0) {
      meal.components.forEach((c) => {
        // If already confirmed, use actualIntakePercent, else initialize at recommendedIntakePercent
        initial[c.id] = c.actualIntakePercent !== undefined ? c.actualIntakePercent : c.recommendedIntakePercent ?? 100;
      });
    } else {
      initial['default'] = isPending ? 75 : 100;
    }
    return initial;
  });

  // Calculate live nutrients from current slider values (extensible across all tracked nutrients)
  const liveNutrients = useMemo(() => {
    if (meal.components && meal.components.length > 0) {
      const scaledComponents = meal.components.map((c) => {
        const percent = sliderValues[c.id] ?? c.recommendedIntakePercent ?? 100;
        return scaleNutrientMap(c, percent / 100);
      });
      const totals = sumNutrientMaps(scaledComponents.map((nutrients) => ({ nutrients })));
      return {
        calories: totals.calories ?? 0,
        sodium_mg: totals.sodium_mg ?? 0,
        carbs_g: totals.carbs_g ?? 0,
        protein_g: totals.protein_g ?? 0,
        nutrients: totals,
      };
    }

    const defaultPercent = (sliderValues['default'] ?? (isPending ? 75 : 100)) / 100;
    const baseNutrients = scaleNutrientMap(
      {
        calories: meal.estimated_calories || meal.calories,
        sodium_mg: meal.estimated_sodium_mg || meal.sodium_mg,
        carbs_g: meal.estimated_carbs_g || meal.carbs_g,
        protein_g: meal.estimated_protein_g || meal.protein_g,
        nutrients: meal.estimated_nutrients || meal.nutrients,
      },
      defaultPercent
    );

    return {
      calories: baseNutrients.calories ?? 0,
      sodium_mg: baseNutrients.sodium_mg ?? 0,
      carbs_g: baseNutrients.carbs_g ?? 0,
      protein_g: baseNutrients.protein_g ?? 0,
      nutrients: baseNutrients,
    };
  }, [meal, sliderValues, isPending]);

  // Shortcut 1: "Ate recommended amount" (sets each slider to its recommended percentage)
  const handleSetRecommended = () => {
    const updated: Record<string, number> = {};
    if (meal.components && meal.components.length > 0) {
      meal.components.forEach((c) => {
        updated[c.id] = c.recommendedIntakePercent ?? 100;
      });
    } else {
      updated['default'] = 75;
    }
    setSliderValues(updated);
  };

  // Shortcut 2: "Ate full dish" (sets all sliders to 100%)
  const handleSetFullDish = () => {
    const updated: Record<string, number> = {};
    if (meal.components && meal.components.length > 0) {
      meal.components.forEach((c) => {
        updated[c.id] = 100;
      });
    } else {
      updated['default'] = 100;
    }
    setSliderValues(updated);
  };

  // Confirm Intake Handler
  const handleConfirmIntake = async () => {
    setIsSubmitting(true);
    setSaveFailed(false);
    try {
      const updated = await DataLayer.confirmMealIntake(meal.id, sliderValues);
      if (updated) {
        fireConfetti({ particleCount: 25 });
        onIntakeUpdated?.(updated);
        setIsTrackerOpen(false);
      } else {
        setSaveFailed(true);
      }
    } catch (err) {
      console.error('Error confirming intake:', err);
      setSaveFailed(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Score styling
  const scoreColor =
    meal.portion_score >= 9.0
      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
      : meal.portion_score >= 8.0
      ? 'bg-amber-100 text-amber-800 border-amber-300'
      : 'bg-rose-100 text-rose-800 border-rose-300';

  return (
    <>
    <Card
      id={`meal-${meal.id}`}
      interactive={Boolean(onClick)}
      onClick={onClick}
      className={`relative overflow-hidden p-4 sm:p-5 transition-all ${
        isPending
          ? 'border-2 border-amber-300 bg-gradient-to-b from-white to-amber-50/30 shadow-xs'
          : 'border border-stone-200/90'
      } ${className}`}
    >
      {/* Pending Intake Banner */}
      {isPending && (
        <div className="mb-3 -mt-1 flex flex-wrap items-center justify-between gap-2 bg-amber-100/80 border border-amber-300 text-amber-900 px-3 py-1.5 rounded-xl">
          <div className="flex items-center gap-1.5 text-xs font-black">
            <Clock className="w-3.5 h-3.5 text-amber-700 animate-pulse" />
            <span>{t.portionCard.intakeStatusPending}</span>
          </div>

          {!readOnly && (
          <div className="flex items-center gap-2">
            {/* Quick Testing Simulation Pill */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                simulate30MinReminder(meal.id, meal.title);
              }}
              title="Test notification trigger immediately"
              className="text-[10px] font-bold text-amber-800 bg-white/80 hover:bg-white border border-amber-300/80 px-2 py-0.5 rounded-md transition-colors cursor-pointer"
            >
              {t.portionCard.simulateReminder}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsTrackerOpen(!isTrackerOpen);
              }}
              className="text-xs font-extrabold text-amber-900 underline flex items-center gap-0.5 cursor-pointer"
            >
              {isTrackerOpen ? (
                <>
                  {t.portionCard.collapse} <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  {t.portionCard.recordIntake} <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
          )}
        </div>
      )}

      {/* Main Meal Row */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
        {/* Dish Thumbnail */}
        <div className="relative w-full sm:w-28 h-40 sm:h-28 shrink-0 rounded-2xl overflow-hidden border-2 border-stone-200/90 bg-stone-100">
          {imageUrl ? (
            <Image
              src={imageUrl}
              alt={meal.title}
              fill
              className="object-cover"
              sizes="(max-width: 640px) 100vw, 112px"
              // Signed links to private photos expire, so skip Next's image cache for them.
              unoptimized={imageUrl !== meal.image_url}
            />
          ) : meal.image_url ? (
            <div className="w-full h-full animate-pulse bg-stone-200" />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-emerald-50 text-emerald-600 text-3xl">
              🥗
            </div>
          )}
          {/* Meal Type Pill */}
          <span className="absolute bottom-2 left-2 bg-stone-900/80 backdrop-blur-xs text-white text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full">
            {t.camera.meals[meal.meal_type] || meal.meal_type}
          </span>
          {/* Re-open the saved AI scan of this plate */}
          {canViewScan && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsScanOpen(true);
              }}
              className="absolute top-2 right-2 inline-flex items-center gap-1 bg-white/90 hover:bg-white text-stone-900 text-[11px] font-bold px-2 py-1 rounded-full border border-stone-200 shadow-sm transition-colors cursor-pointer"
            >
              <ScanSearch className="w-3.5 h-3.5 text-emerald-600" />
              {t.portionCard.viewAiScan}
            </button>
          )}
        </div>

        {/* Content Details */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-stone-500">{meal.time_label}</span>
                {isPending ? (
                  <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-200">
                    {t.portionCard.estimatedTag}
                  </span>
                ) : (
                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center gap-0.5">
                    <CheckCircle className="w-2.5 h-2.5" /> {t.portionCard.intakeStatusConfirmed}
                  </span>
                )}
              </div>
              <h4 className="text-base sm:text-lg font-bold text-stone-900 leading-snug break-words">
                {meal.title}
              </h4>
            </div>

            <div className="flex items-center gap-2">
              {/* Portion Score Pill */}
              <div
                className={`shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full border-2 font-black text-sm ${scoreColor}`}
              >
                <Star className="w-3.5 h-3.5 fill-current text-amber-500" />
                <span>{meal.portion_score.toFixed(1)}</span>
              </div>

              {onDelete && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete();
                  }}
                  className="p-1.5 text-stone-400 hover:text-rose-500 hover:bg-rose-50 rounded-full transition-colors cursor-pointer"
                  title={t.portionCard.deleteMeal}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Friendly Note */}
          {meal.friendly_note && (
            <div className="mt-2 text-xs sm:text-sm text-stone-600 bg-stone-50 rounded-xl p-2.5 border border-stone-200/60 flex items-start gap-2">
              <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
              <p className="line-clamp-2">{meal.friendly_note}</p>
            </div>
          )}

          {/* Nutrient Quick Badges (extensible across all tracked nutrients) */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
            {getPresentNutrients(
              isPending
                ? {
                    calories: meal.estimated_calories || meal.calories,
                    sodium_mg: meal.estimated_sodium_mg || meal.sodium_mg,
                    carbs_g: meal.estimated_carbs_g || meal.carbs_g,
                    protein_g: meal.estimated_protein_g || meal.protein_g,
                    nutrients: meal.estimated_nutrients || meal.nutrients,
                  }
                : meal,
              { language, context: 'report', includeZero: true, keys: trackedNutrients }
            ).map((n) => (
              <span
                key={n.def.key}
                className={`inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded-lg border ${n.def.badgeClass}`}
              >
                {n.def.key === 'calories' && <Flame className="w-3 h-3 text-orange-500" />}
                <span>
                  {n.def.key === 'calories'
                    ? `${n.value} ${n.unit}${isPending ? ` ${t.portionCard.estShort}` : ''}`
                    : `${n.label} ${n.value}${n.unit}`}
                </span>
              </span>
            ))}
            {meal.components && meal.components.length > 0 && (
              <span className="text-[11px] font-bold text-stone-500 ml-0.5">
                ({meal.components.length})
              </span>
            )}

            {/* Edit intake toggle button for confirmed meals */}
            {!isPending && !readOnly && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsTrackerOpen(!isTrackerOpen);
                }}
                className="text-[11px] font-bold text-stone-500 hover:text-stone-800 hover:bg-stone-100 px-2 py-0.5 rounded-md border border-stone-200 transition-colors ml-auto cursor-pointer"
              >
                {isTrackerOpen ? (language === 'th' ? 'ปิดเครื่องมือ' : 'Close Tracker') : (language === 'th' ? 'แก้ไขการทาน ✏️' : 'Edit Intake ✏️')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Doctor view: what the AI recommended vs what the patient actually ate, per food */}
      {readOnly && meal.components && meal.components.length > 0 && (
        <div className="mt-3 pt-3 border-t border-dashed border-stone-200 space-y-1.5">
          {meal.components.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-stone-800 truncate">{c.name}</span>
              <span className="flex items-center gap-1.5 shrink-0 text-[11px] font-bold">
                <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                  {t.portionCard.recShort} {c.recommendedIntakePercent ?? 100}%
                </span>
                <span className="text-stone-400">→</span>
                <span className="text-stone-900 bg-stone-100 border border-stone-200 px-1.5 py-0.5 rounded-md">
                  {isPending || c.actualIntakePercent === undefined
                    ? t.doctorPortal.notRecorded
                    : `${t.portionCard.ateShort} ${c.actualIntakePercent}%`}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Actual Intake Tracker Panel (Requirement 2) */}
      {isTrackerOpen && !readOnly && (
        <div className="mt-4 pt-4 border-t-2 border-dashed border-stone-200/90 space-y-4 animate-fadeIn">
          {/* Tracker Header */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 bg-stone-50 p-3 rounded-2xl border border-stone-200">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-black text-stone-800">
                <Utensils className="w-3.5 h-3.5 text-emerald-600" />
                <span>{language === 'th' ? 'บันทึกการทานจริง' : 'Actual Intake Tracker'}</span>
              </div>
              <p className="text-[11px] text-stone-500 mt-0.5">
                {language === 'th' ? 'บันทึกเปอร์เซ็นต์ของอาหารที่ทานจริงเทียบกับที่กล้องตรวจพบ' : 'Record the percentage actually eaten relative to what was originally detected.'}
              </p>
            </div>

            {/* Shortcut Buttons */}
            <div className="flex items-center gap-1.5 self-stretch sm:self-auto justify-end">
              <button
                type="button"
                onClick={handleSetRecommended}
                className="text-[11px] font-bold text-emerald-800 bg-emerald-100/80 hover:bg-emerald-200/90 border border-emerald-300 px-2.5 py-1 rounded-xl transition-all cursor-pointer shadow-2xs"
                title="Sets each slider to the portion recommended by Magic Plate"
              >
                {language === 'th' ? '✨ ทานตามคำแนะนำ' : '✨ Ate recommended amount'}
              </button>
              <button
                type="button"
                onClick={handleSetFullDish}
                className="text-[11px] font-bold text-stone-700 bg-white hover:bg-stone-100 border border-stone-300 px-2.5 py-1 rounded-xl transition-all cursor-pointer shadow-2xs"
                title="Sets all sliders to 100%"
              >
                {language === 'th' ? '🍽️ ทานหมดจาน' : '🍽️ Ate full dish'}
              </button>
            </div>
          </div>

          {/* Component Sliders */}
          <div className="space-y-3">
            {meal.components && meal.components.length > 0 ? (
              meal.components.map((comp) => {
                const currentVal = sliderValues[comp.id] ?? comp.recommendedIntakePercent ?? 100;
                const recPercent = comp.recommendedIntakePercent ?? 100;
                const categoryEmoji =
                  comp.category === 'veggies' ? '🥦' : comp.category === 'protein' ? '🍗' : '🍚';

                return (
                  <div
                    key={comp.id}
                    className="bg-white rounded-xl border border-stone-200/90 p-3 space-y-2 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span>{categoryEmoji}</span>
                        <span className="font-extrabold text-stone-900">{comp.name}</span>
                        <span className="text-[10px] text-stone-400">
                          ({t.portionCard.originalDetected} {comp.detectedRatio}%)
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                          {t.portionCard.recShort} {recPercent}%
                        </span>
                        <span className="text-xs font-black text-stone-900 bg-stone-100 px-2 py-0.5 rounded-md border border-stone-200 min-w-12 text-center">
                          {t.portionCard.ateShort} {currentVal}%
                        </span>
                      </div>
                    </div>

                    {/* Multi-nutrient amounts for this food item at current intake % */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {getPresentNutrients(
                        { nutrients: scaleNutrientMap(comp, currentVal / 100) },
                        { language, context: 'foodBadge', includeZero: currentVal === 0, keys: trackedNutrients }
                      ).map((n) => (
                        <span
                          key={n.def.key}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${n.def.badgeClass}`}
                        >
                          {n.label} {n.value}{n.unit}
                        </span>
                      ))}
                    </div>

                    {/* Adjustable Slider initialized at recommended % */}
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="text-[10px] text-stone-400 font-bold">0%</span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="5"
                        value={currentVal}
                        onChange={(e) =>
                          setSliderValues((prev) => ({
                            ...prev,
                            [comp.id]: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-emerald-600 cursor-pointer h-2 bg-stone-200 rounded-lg"
                        aria-label={`Adjust eaten percentage for ${comp.name}`}
                      />
                      <span className="text-[10px] text-stone-400 font-bold">100%</span>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-stone-500">
                      <span>
                        {t.portionCard.consumedLabel} ~{Math.round((extractNutrientMap(comp).calories ?? comp.calories) * (currentVal / 100))} kcal ({t.portionCard.ofTotal} {comp.calories} kcal)
                      </span>
                      {currentVal === recPercent && (
                        <span className="text-emerald-700 font-bold">{t.portionCard.matchesRec}</span>
                      )}
                      {currentVal === 100 && recPercent < 100 && (
                        <span className="text-amber-700 font-bold">{t.portionCard.ateFullPortion}</span>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              /* Fallback single whole-dish slider if components not present */
              <div className="bg-white rounded-xl border border-stone-200/90 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-stone-800">
                  <span>{t.portionCard.wholeDishConsumed}</span>
                  <span className="bg-stone-100 px-2 py-0.5 rounded-md">
                    {sliderValues['default'] ?? 75}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={sliderValues['default'] ?? 75}
                  onChange={(e) =>
                    setSliderValues((prev) => ({ ...prev, default: Number(e.target.value) }))
                  }
                  className="w-full accent-emerald-600 cursor-pointer h-2 bg-stone-200 rounded-lg"
                />
              </div>
            )}
          </div>

          {/* Live Actual Calculation Summary & Confirm Button */}
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] uppercase font-black text-emerald-800 tracking-wider">
                {t.portionCard.calculatedActualIntake}
              </span>
              <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs font-bold text-stone-800">
                {getPresentNutrients(liveNutrients, {
                  language,
                  context: 'report',
                  includeZero: true,
                  keys: trackedNutrients,
                }).map((n) => (
                  <span
                    key={n.def.key}
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${n.def.badgeClass}`}
                  >
                    {n.def.key === 'calories'
                      ? `${n.value} ${n.unit}`
                      : `${n.label} ${n.value}${n.unit}`}
                  </span>
                ))}
              </div>
              <span className="text-[10px] text-stone-500 block mt-1">
                {t.portionCard.originallyDetected} {meal.estimated_calories || meal.calories} kcal
              </span>
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleConfirmIntake}
              className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              <CheckCircle className="w-3.5 h-3.5" />
              <span>{isSubmitting ? (language === 'th' ? 'กำลังบันทึก...' : 'Saving...') : (language === 'th' ? 'ยืนยันการทานจริง' : 'Confirm Actual Intake')}</span>
            </button>
          </div>
          {saveFailed && (
            <p role="alert" className="mt-2 p-3 rounded-xl bg-rose-50 text-rose-800 text-sm font-semibold">
              {t.common.saveFailed}
            </p>
          )}
        </div>
      )}
    </Card>
    {/* Rendered outside the Card so the card's hover animation can't trap the popup */}
    {canViewScan && (
      <MealScanViewer meal={meal} isOpen={isScanOpen} onClose={() => setIsScanOpen(false)} />
    )}
    </>
  );
}
