'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Mascot } from '@/components/mascot/Mascot';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import { fireConfetti } from '@/components/effects/Confetti';
import { MealPlannerCalendar, formatDateKey } from '@/components/calendar/MealPlannerCalendar';
import { DataLayer } from '@/lib/data-layer';
import type { NextMealOption, Meal } from '@/lib/mock-data';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { extractNutrientMap, getPresentNutrients, sumNutrientMaps, TRACKED_NUTRIENTS } from '@/lib/nutrition/nutrients';
import { useTrackedNutrients } from '@/lib/nutrition/useTrackedNutrients';
import { useNutrientLimits } from '@/lib/nutrition/useNutrientLimits';
import {
  Sparkles,
  CheckCircle2,
  Clock,
  Flame,
  ArrowRight,
  Info,
} from 'lucide-react';

export default function NextMealPage() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const trackedNutrients = useTrackedNutrients();
  // Daily amounts: general guideline (free plan) or doctor-set (subscription)
  const limits = useNutrientLimits();
  const [options, setOptions] = useState<NextMealOption[]>([]);
  const [selectedId, setSelectedId] = useState<string>('opt-low-sodium');
  const [isChosenModalOpen, setIsChosenModalOpen] = useState<boolean>(false);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());

  useEffect(() => {
    async function load() {
      const opts = DataLayer.getNextMealOptions();
      setOptions(opts);
      const m = await DataLayer.getMeals();
      setMeals(m);
    }
    load();
  }, []);

  const selectedOption = options.find((o) => o.id === selectedId) || options[0];

  // Daily budget from the user's limits
  const dailyBudget = {
    calories: limits.calories.amount,
    sodium: limits.sodium_mg.amount,
    carbs: limits.carbs_g.amount,
    protein: limits.protein_g.amount,
  };

  // Filter meals for the selected date
  const dayMeals = useMemo(
    () => DataLayer.filterMealsByDate(meals, selectedDate),
    [meals, selectedDate]
  );

  const isToday = formatDateKey(selectedDate) === formatDateKey(new Date());
  const dateLabel = isToday
    ? t.common.today
    : selectedDate.toLocaleDateString(language === 'th' ? 'th-TH' : 'en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });

  // Separate confirmed vs pending intake meals for the chosen date
  const confirmedDayMeals = useMemo(
    () => dayMeals.filter((m) => m.status !== 'pending_intake'),
    [dayMeals]
  );

  // Consumed actual intake before dinner for the chosen date
  const consumedCalories = confirmedDayMeals.reduce((sum, m) => sum + m.calories, 0);
  const consumedSodium = confirmedDayMeals.reduce((sum, m) => sum + m.sodium_mg, 0);
  const consumedCarbs = confirmedDayMeals.reduce((sum, m) => sum + m.carbs_g, 0);
  const consumedProtein = confirmedDayMeals.reduce((sum, m) => sum + m.protein_g, 0);

  // Tracked optional nutrients (fat, sugar, ...): same budget cards as sodium/carbs/protein,
  // measured against the user's daily amount (limit or goal).
  const extraNutrientRows = useMemo(() => {
    const consumed = sumNutrientMaps(confirmedDayMeals);
    const optionMap = selectedOption ? extractNutrientMap(selectedOption) : {};
    return TRACKED_NUTRIENTS.filter((def) => !def.core && limits[def.key] && trackedNutrients.includes(def.key)).map((def) => {
      const guide = limits[def.key];
      const withMeal = (consumed[def.key] ?? 0) + (optionMap[def.key] ?? 0);
      return {
        def,
        guide,
        label: language === 'th' ? def.labelTh : def.labelEn,
        unit: language === 'th' ? def.unitTh : def.unitEn,
        withMeal,
        remaining: guide.amount - withMeal,
      };
    });
  }, [confirmedDayMeals, selectedOption, trackedNutrients, language, limits]);

  // Baseline remaining before this meal
  const baselineRemaining = {
    calories: Math.max(dailyBudget.calories - consumedCalories, 0),
    sodium: Math.max(dailyBudget.sodium - consumedSodium, 0),
    carbs: Math.max(dailyBudget.carbs - consumedCarbs, 0),
    protein: Math.max(dailyBudget.protein - consumedProtein, 0),
  };

  // Projected remaining AFTER chosen meal
  const projectedAfter = {
    calories: baselineRemaining.calories - (selectedOption?.calories || 0),
    sodium: baselineRemaining.sodium - (selectedOption?.sodium_mg || 0),
    carbs: baselineRemaining.carbs - (selectedOption?.carbs_g || 0),
    protein: baselineRemaining.protein - (selectedOption?.protein_g || 0),
  };

  const getOptionTitle = (opt: NextMealOption) => {
    if (language !== 'th') return opt.title;
    if (opt.id === 'opt-low-sodium') return 'สเต็กปลาค็อดอบเลมอนกับควินัวและซูกินีย่าง';
    if (opt.id === 'opt-high-protein') return 'อกไก่ย่างสมุนไพรกระทะร้อนกับบรอกโคลินีผัด';
    if (opt.id === 'opt-high-fiber') return 'โบวล์ถั่วชิกพีอบเครื่องเทศกับกะหล่ำดาวสายรุ้ง';
    return opt.title;
  };

  const getOptionTag = (opt: NextMealOption) => {
    if (language !== 'th') return opt.tag;
    if (opt.id === 'opt-low-sodium') return 'คุมโซเดียมพิเศษ';
    if (opt.id === 'opt-high-protein') return 'เสริมโปรตีนลีน';
    if (opt.id === 'opt-high-fiber') return 'สมดุลไฟเบอร์สูง';
    return opt.tag;
  };

  const getOptionDescription = (opt: NextMealOption) => {
    if (language !== 'th') return opt.description;
    if (opt.id === 'opt-low-sodium') return 'ปลาค็อดอบสมุนไพรสดและผิวเลมอน เสิร์ฟพร้อมควินัวและซูกินีย่างกระทะ';
    if (opt.id === 'opt-high-protein') return 'อกไก่ย่างกระทะร้อนหมักโรสแมรี่ เสิร์ฟคู่บรอกโคลินีสดผัดน้ำมันมะกอก';
    if (opt.id === 'opt-high-fiber') return 'ถั่วชิกพีอบขมิ้นและยี่หร่า พร้อมดอกกะหล่ำย่าง บีทรูท และน้ำสลัดทาฮินีมะนาว';
    return opt.description;
  };

  const getOptionWhyThisMeal = (opt: NextMealOption) => {
    if (language !== 'th') return opt.why_this_meal;
    if (opt.id === 'opt-low-sodium') return 'มื้อก่อนหน้าของคุณได้รับโซเดียมค่อนข้างมาก เมนูปลาค็อดจานนี้มีโซเดียมเพียง 280 มก. ช่วยให้คุณยังคงอยู่ในเกณฑ์ปลอดภัยของแพทย์สั่ง (<1,800 มก.)';
    if (opt.id === 'opt-high-protein') return 'คุณยังขาดโปรตีนอีกเพื่อให้ถึงเป้าหมายรายวัน อกไก่จานนี้ให้โปรตีนคุณภาพสูง 42 กรัม โดยไม่เพิ่มคาร์บหรือไขมันส่วนเกิน';
    if (opt.id === 'opt-high-fiber') return 'กากใยอาหารสูงถึง 14 กรัม ช่วยชะลอการดูดซึมน้ำตาลหลังมื้ออาหาร และช่วยให้อิ่มสบายท้องตลอดคืน';
    return opt.why_this_meal;
  };

  const handleChooseMeal = async () => {
    if (!selectedOption) return;

    const mealDate = new Date(selectedDate);
    mealDate.setHours(19, 0, 0, 0);

    const newLogged = await DataLayer.logMeal({
      title: getOptionTitle(selectedOption),
      meal_type: 'dinner',
      image_url: selectedOption.image_url,
      portion_score: 9.7,
      calories: selectedOption.calories,
      sodium_mg: selectedOption.sodium_mg,
      carbs_g: selectedOption.carbs_g,
      protein_g: selectedOption.protein_g,
      friendly_note: `${t.prescription.badge}: ${getOptionTag(selectedOption)} (${dateLabel})`,
      logged_at: mealDate.toISOString(),
      time_label: '7:00 PM',
      status: 'pending_intake',
      estimated_calories: selectedOption.calories,
      estimated_sodium_mg: selectedOption.sodium_mg,
      estimated_carbs_g: selectedOption.carbs_g,
      estimated_protein_g: selectedOption.protein_g,
      // Save every nutrient of the dish (including fat, sugar, fiber, ...)
      nutrients: extractNutrientMap(selectedOption),
      estimated_nutrients: extractNutrientMap(selectedOption),
    });

    setMeals((prev) => [newLogged, ...prev]);
    setIsChosenModalOpen(true);
    fireConfetti();
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-fadeIn">
      {/* Top Header */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-100/80 px-2.5 py-0.5 rounded-full border border-emerald-200">
            {t.nextMeal.badge}
          </span>
          <span className="text-xs text-stone-500 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> {t.nextMeal.dinnerPlanner}
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">
          {t.nextMeal.title}
        </h1>
        <p className="text-xs sm:text-sm text-stone-600 mt-1">
          {t.nextMeal.subtitle}
        </p>
      </div>

      {/* Meal Planning Calendar */}
      <MealPlannerCalendar
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
        meals={meals}
      />

      {/* Earlier meals on selected date banner */}
      {dayMeals.length > 0 ? (
        <div className="bg-emerald-50/70 rounded-2xl border border-emerald-200/80 p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <span className="font-extrabold text-emerald-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {t.nextMeal.loggedOnDate} {dateLabel}:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {dayMeals.map((m) => {
                const isPending = m.status === 'pending_intake';
                return (
                  <span
                    key={m.id}
                    className={`border text-stone-800 font-semibold px-2.5 py-1 rounded-xl shadow-2xs flex items-center gap-1 ${
                      isPending ? 'bg-amber-50/80 border-amber-300' : 'bg-white border-emerald-200/90'
                    }`}
                  >
                    <span className="text-[10px] uppercase font-bold text-emerald-700 mr-1">
                      {m.meal_type}
                    </span>
                    <span>{m.title}</span>
                    <span className="text-stone-500 text-[11px]">
                      ({isPending ? `~${m.estimated_calories || m.calories} ${t.common.calories}` : `${m.calories} ${t.common.calories}`})
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
          <span className="text-emerald-800 font-bold whitespace-nowrap bg-white/80 px-2.5 py-1 rounded-lg border border-emerald-200">
            {consumedCalories} {t.common.calories} {t.nextMeal.confirmedIntake}
          </span>
        </div>
      ) : (
        <div className="bg-stone-50 rounded-2xl border border-stone-200/80 p-3.5 flex items-center gap-2.5 text-xs text-stone-600">
          <Info className="w-4 h-4 text-stone-400 shrink-0" />
          <span>{t.nextMeal.noEarlierMeals}</span>
        </div>
      )}

      {/* Dynamic Section: "Your Remaining Needs" Live Dynamic Bars */}
      <Card variant="white" className="p-5 sm:p-6 border-2 border-stone-200/90 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 mb-4 pb-3 border-b border-stone-100">
          <div>
            <h2 className="text-base sm:text-lg font-black text-stone-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-600" /> {t.nextMeal.remainingAllowancesTitle} ({dateLabel})
            </h2>
            <p className="text-xs text-stone-500">
              {t.nextMeal.remainingAllowancesDesc}
            </p>
          </div>

          <div className="text-xs font-bold text-stone-700 bg-stone-100 px-3 py-1 rounded-full">
            {t.nextMeal.previewing} <span className="text-emerald-700 font-black">{selectedOption ? getOptionTag(selectedOption) : ''}</span>
          </div>
        </div>

        {/* 4 Dynamic Progress Bars */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Energy / Calories */}
          <div className="p-3.5 rounded-2xl bg-orange-50/60 border border-orange-200/70 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-orange-950 flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-orange-500" /> {t.home.energyBalanceTitle.split(' ')[0]}
              </span>
              <span className="font-bold text-orange-900">
                {projectedAfter.calories >= 0
                  ? `${projectedAfter.calories} ${t.nextMeal.calLeft}`
                  : `+${Math.abs(projectedAfter.calories)} ${t.nextMeal.calOver}`}
              </span>
            </div>
            <ProgressBar
              current={consumedCalories + (selectedOption?.calories || 0)}
              max={dailyBudget.calories}
              size="sm"
              autoStatusColor
              showValues={false}
            />
            <span className="text-[10px] text-stone-500 block">
              {t.nextMeal.calBudget} {dailyBudget.calories} {t.common.calories}
            </span>
          </div>

          {/* Sodium */}
          {trackedNutrients.includes('sodium_mg') && (
          <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200/70 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-emerald-950">{t.home.sodiumTitle}</span>
              <span className="font-bold text-emerald-900">
                {projectedAfter.sodium >= 0
                  ? `${projectedAfter.sodium} ${t.nextMeal.sodiumBuffer}`
                  : `${Math.abs(projectedAfter.sodium)} ${t.nextMeal.sodiumOver}`}
              </span>
            </div>
            <ProgressBar
              current={consumedSodium + (selectedOption?.sodium_mg || 0)}
              max={dailyBudget.sodium}
              size="sm"
              autoStatusColor
              showValues={false}
            />
            <span className="text-[10px] text-emerald-700 font-semibold block">
              {t.nextMeal.sodiumRxLimit} {dailyBudget.sodium} {t.common.mg}
            </span>
          </div>
          )}

          {/* Carbs */}
          {trackedNutrients.includes('carbs_g') && (
          <div className="p-3.5 rounded-2xl bg-amber-50/60 border border-amber-200/70 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-amber-950">{t.home.carbsTitle}</span>
              <span className="font-bold text-amber-900">
                {projectedAfter.carbs >= 0
                  ? `${projectedAfter.carbs} ${t.nextMeal.carbsLeft}`
                  : `+${Math.abs(projectedAfter.carbs)} ${t.nextMeal.carbsOver}`}
              </span>
            </div>
            <ProgressBar
              current={consumedCarbs + (selectedOption?.carbs_g || 0)}
              max={dailyBudget.carbs}
              size="sm"
              autoStatusColor
              showValues={false}
            />
            <span className="text-[10px] text-stone-500 block">
              {t.nextMeal.carbsCap} {dailyBudget.carbs} {t.common.grams}
            </span>
          </div>
          )}

          {/* Protein */}
          {trackedNutrients.includes('protein_g') && (
          <div className="p-3.5 rounded-2xl bg-sky-50/60 border border-sky-200/70 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-sky-950">{t.home.proteinTitle}</span>
              <span className="font-bold text-sky-900">
                {projectedAfter.protein <= 0
                  ? t.nextMeal.proteinGoalHit
                  : `${projectedAfter.protein} ${t.nextMeal.proteinToGo}`}
              </span>
            </div>
            <ProgressBar
              current={consumedProtein + (selectedOption?.protein_g || 0)}
              max={dailyBudget.protein}
              size="sm"
              autoStatusColor={false}
              color="softblue"
              showValues={false}
            />
            <span className="text-[10px] text-stone-500 block">
              {t.nextMeal.proteinGoal} {dailyBudget.protein} {t.common.grams}
            </span>
          </div>
          )}

          {/* Tracked optional nutrients: same card as sodium/carbs (limits) or protein (goals) */}
          {extraNutrientRows.map((n) => (
            <div key={n.def.key} className={`p-3.5 rounded-2xl border space-y-1.5 ${n.def.badgeClass}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold">{n.label}</span>
                <span className="font-bold">
                  {n.guide.kind === 'limit'
                    ? n.remaining >= 0
                      ? `${n.remaining} ${n.unit} ${t.nextMeal.amountLeft}`
                      : `+${Math.abs(n.remaining)} ${n.unit} ${t.nextMeal.amountOver}`
                    : n.remaining <= 0
                      ? t.nextMeal.proteinGoalHit
                      : `${n.remaining} ${n.unit} ${t.nextMeal.amountToGo}`}
                </span>
              </div>
              <ProgressBar
                current={n.withMeal}
                max={n.guide.amount}
                size="sm"
                autoStatusColor={n.guide.kind === 'limit'}
                color="green"
                showValues={false}
              />
              <span className="text-[10px] text-stone-500 block">
                {n.guide.kind === 'limit' ? t.nextMeal.carbsCap : t.nextMeal.proteinGoal} {n.guide.amount} {n.unit}
              </span>
            </div>
          ))}
        </div>
      </Card>

      {/* 3 Option Cards */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-black text-stone-900">
            {t.nextMeal.recommendedTitle}
          </h2>
          <span className="text-xs text-stone-500">{t.nextMeal.tapToCompare}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {options.map((option) => {
            const isSelected = option.id === selectedId;

            return (
              <div
                key={option.id}
                onClick={() => setSelectedId(option.id)}
                className={`pal-card-interactive p-4 sm:p-5 flex flex-col justify-between cursor-pointer select-none relative ${
                  isSelected
                    ? 'border-emerald-500 ring-4 ring-emerald-100 bg-white'
                    : 'border-stone-200/90 bg-stone-50/50 hover:bg-white'
                }`}
              >
                {isSelected && (
                  <div className="absolute -top-3 right-4 bg-emerald-500 text-white text-[11px] font-black uppercase tracking-wider px-3 py-0.5 rounded-full shadow-md flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {t.nextMeal.selectedBadge}
                  </div>
                )}

                <div>
                  {/* Dish Photo */}
                  <div className="relative w-full h-40 rounded-2xl overflow-hidden border border-stone-200 mb-3 bg-stone-100">
                    <Image
                      src={option.image_url}
                      alt={option.title}
                      fill
                      className="object-cover"
                      sizes="(max-width: 768px) 100vw, 33vw"
                    />
                    <div className="absolute bottom-2 left-2 bg-stone-900/80 backdrop-blur-xs text-white text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {option.prep_time}
                    </div>
                  </div>

                  {/* Tag badge */}
                  <span className="inline-block text-[11px] font-extrabold uppercase tracking-wide text-emerald-800 bg-emerald-100/70 border border-emerald-200 px-2.5 py-0.5 rounded-full mb-2">
                    {getOptionTag(option)}
                  </span>

                  <h3 className="text-base font-bold text-stone-900 leading-snug">
                    {getOptionTitle(option)}
                  </h3>

                  <p className="text-xs text-stone-600 mt-2 line-clamp-2">
                    {getOptionDescription(option)}
                  </p>
                </div>

                {/* Macro summary pills */}
                <div className="mt-4 pt-3 border-t border-stone-100">
                  <div className="grid grid-cols-2 gap-2 text-xs font-semibold mb-3">
                    {/* Only the nutrients this user tracks */}
                    {getPresentNutrients(option, { language, context: 'report', includeZero: true, keys: trackedNutrients }).map((n) => (
                      <div key={n.def.key} className={`p-1.5 rounded-lg border ${n.def.badgeClass}`}>
                        {n.def.key === 'calories' ? `🔥 ${n.value} ${t.common.calories}` : `${n.label} ${n.value} ${n.unit}`}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* "Why this meal?" Explanation & CTA Section */}
      {selectedOption && (
        <Card
          variant="mint"
          className="p-5 sm:p-6 border-2 border-emerald-300 shadow-md relative overflow-hidden"
        >
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-white border-2 border-emerald-200 flex items-center justify-center shrink-0 shadow-xs">
                <Mascot expression="thinking" size="sm" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-emerald-800 bg-white/80 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                    {t.nextMeal.whyThisMeal}
                  </span>
                </div>
                <h4 className="text-base sm:text-lg font-black text-emerald-950">
                  {getOptionTitle(selectedOption)}
                </h4>
                <p className="text-xs sm:text-sm text-emerald-900/90 leading-relaxed max-w-2xl">
                  {getOptionWhyThisMeal(selectedOption)}
                </p>
              </div>
            </div>

            {/* CTA Button */}
            <div className="w-full lg:w-auto shrink-0">
              <button
                type="button"
                onClick={handleChooseMeal}
                className="w-full lg:w-auto px-6 py-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm sm:text-base shadow-lg shadow-emerald-600/20 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {t.nextMeal.chooseThisMeal} ({dateLabel}) <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </Card>
      )}

      {/* Confirmation Modal */}
      <ResponsiveSheet
        isOpen={isChosenModalOpen}
        onClose={() => setIsChosenModalOpen(false)}
        title={t.nextMeal.chosenModalTitle}
      >
        <div className="text-center py-2 space-y-4">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-emerald-50 border-2 border-emerald-200 flex items-center justify-center">
            <Mascot expression="celebrating" size="md" />
          </div>

          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-100/80 px-3 py-1 rounded-full border border-emerald-200">
              {dateLabel}
            </span>
            <h3 className="text-xl font-black text-stone-900 mt-2">
              {selectedOption ? getOptionTitle(selectedOption) : ''}
            </h3>
            <p className="text-xs sm:text-sm text-stone-600 max-w-sm mx-auto mt-1">
              {t.nextMeal.chosenModalDesc}
            </p>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => setIsChosenModalOpen(false)}
              className="flex-1 py-3 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-sm transition-colors cursor-pointer"
            >
              {t.nextMeal.keepBrowsingBtn}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsChosenModalOpen(false);
                router.push('/?celebrate=true');
              }}
              className="flex-1 py-3 rounded-full bg-emerald-600 text-white font-bold text-sm hover:bg-emerald-700 transition-colors shadow-md cursor-pointer"
            >
              {t.nextMeal.viewDashboardBtn}
            </button>
          </div>
        </div>
      </ResponsiveSheet>
    </div>
  );
}
