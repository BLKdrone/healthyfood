'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Mascot } from '@/components/mascot/Mascot';
import { fireConfetti } from '@/components/effects/Confetti';
import { DataLayer } from '@/lib/data-layer';
import type { Goal, RxSuggestion, Meal } from '@/lib/mock-data';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { getPresentNutrients, sumNutrientMaps } from '@/lib/nutrition/nutrients';
import { useTrackedNutrients } from '@/lib/nutrition/useTrackedNutrients';
import { useNutrientLimits } from '@/lib/nutrition/useNutrientLimits';
import {
  ShieldCheck,
  CheckCircle2,
  Circle,
  Sparkles,
  Calendar,
  ChevronRight,
  HeartPulse,
} from 'lucide-react';

export default function PrescriptionPage() {
  const { t, language } = useTranslation();
  const trackedNutrients = useTrackedNutrients();
  // Daily amounts: general guideline (free plan) or doctor-set (subscription)
  const limits = useNutrientLimits();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [rxSuggestions, setRxSuggestions] = useState<RxSuggestion[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [checklistStatus, setChecklistStatus] = useState<Record<string, boolean>>({
    'chk-1': true,
    'chk-2': true,
    'chk-3': false,
    'chk-4': true,
  });

  useEffect(() => {
    async function loadData() {
      const g = await DataLayer.getGoals();
      setGoals(g);
      setRxSuggestions(DataLayer.getRxSuggestions());
      const m = await DataLayer.getMeals();
      setMeals(m);
    }
    loadData();
  }, []);

  const handleToggleGoal = async (id: string) => {
    const updated = await DataLayer.toggleGoal(id);
    setGoals(updated);
    fireConfetti({ particleCount: 20 });
  };

  const handleToggleCheck = (id: string) => {
    setChecklistStatus((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
    fireConfetti({ particleCount: 15 });
  };

  // What was actually eaten today: only today's meals, and only once their intake is confirmed.
  const todayConfirmed = sumNutrientMaps(
    DataLayer.filterMealsByDate(meals, new Date()).filter((m) => m.status !== 'pending_intake')
  );
  const consumedSodium = todayConfirmed.sodium_mg ?? 0;
  const consumedSugar = todayConfirmed.sugar_g ?? 0;
  const sodiumLimit = limits.sodium_mg.amount;
  const sugarLimit = limits.sugar_g.amount;

  const checklistItems = [
    {
      id: 'chk-1',
      title: t.prescription.checkItems.rule502525Title,
      desc: t.prescription.checkItems.rule502525Desc,
    },
    {
      id: 'chk-2',
      title: t.prescription.checkItems.sodiumCapTitle,
      desc: t.prescription.checkItems.sodiumCapDesc,
    },
    {
      id: 'chk-3',
      title: t.prescription.checkItems.visualLogTitle,
      desc: t.prescription.checkItems.visualLogDesc,
    },
    {
      id: 'chk-4',
      title: t.prescription.checkItems.hydrationTitle,
      desc: t.prescription.checkItems.hydrationDesc,
    },
  ];

  const getGoalLabel = (goal: Goal) => {
    if (language !== 'th') return goal.label;
    if (goal.id === 'g-sodium') return 'ลดโซเดียม (<1,800 มก.)';
    if (goal.id === 'g-sugar') return 'ควบคุมระดับน้ำตาลในเลือด';
    if (goal.id === 'g-weight') return 'รักษาน้ำหนักตัว (2,000 แคลอรี่)';
    if (goal.id === 'g-fiber') return 'เพิ่มไฟเบอร์และกากใยอาหาร';
    return goal.label;
  };

  const getDishTitle = (dish: RxSuggestion) => {
    if (language !== 'th') return dish.title;
    if (dish.id === 'rx-lemon-cod') return 'สเต็กปลาค็อดอบเลมอนกับควินัวและซูกินีย่าง';
    if (dish.id === 'rx-herb-chicken') return 'อกไก่ย่างสมุนไพรกระทะร้อนกับบรอกโคลินีผัดกระเทียม';
    if (dish.id === 'rx-chickpea-bowl') return 'โบวล์ถั่วชิกพีอบเครื่องเทศกับกะหล่ำดาวสายรุ้ง';
    return dish.title;
  };

  const getDishNote = (dish: RxSuggestion) => {
    if (language !== 'th') return dish.dietitian_note;
    if (dish.id === 'rx-lemon-cod') return 'โซเดียมต่ำมากเพียง 280 มก. เลมอนช่วยชูรสชาติธรรมชาติโดยไม่ต้องพึ่งเกลือ';
    if (dish.id === 'rx-herb-chicken') return 'โปรตีนเน้นๆ 42 กรัม เสริมความแข็งแรงของกล้ามเนื้อ และควบคุมน้ำตาลได้ดีเยี่ยม';
    if (dish.id === 'rx-chickpea-bowl') return 'กากใยสูงถึง 14 กรัม ช่วยดูดซับน้ำตาลและขับโซเดียมส่วนเกินออกจากร่างกาย';
    return dish.dietitian_note;
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-fadeIn">
      {/* Header Banner */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-100/80 px-2.5 py-0.5 rounded-full border border-emerald-200">
            {t.prescription.badge}
          </span>
          <span className="text-xs text-stone-500 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" /> {t.prescription.activeRx}
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">
          {t.prescription.title}
        </h1>
        <p className="text-xs sm:text-sm text-stone-600 mt-1">
          {t.prescription.subtitle}
        </p>
      </div>

      {/* Doctor Avatar Card */}
      <Card variant="white" className="p-5 sm:p-6 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative w-16 h-16 rounded-2xl overflow-hidden border-2 border-emerald-300 bg-emerald-50 shrink-0">
              <Image
                src="https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=150&auto=format&fit=crop&q=80"
                alt="Dr. Evelyn Reed"
                fill
                className="object-cover"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-stone-900">{t.prescription.drName}</h3>
                <ShieldCheck className="w-4 h-4 text-emerald-600 fill-emerald-100" />
              </div>
              <p className="text-xs font-semibold text-emerald-700">
                {t.prescription.drRole}
              </p>
              <p className="text-[11px] text-stone-500">{t.prescription.drClinic}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-stretch sm:self-auto justify-end">
            <div className="flex items-center gap-2 bg-emerald-50 text-emerald-900 border border-emerald-200/90 rounded-2xl px-3 py-2">
              <Mascot expression="doctor" size="sm" />
              <div className="text-left">
                <span className="text-[10px] uppercase font-bold text-emerald-600 block">
                  {t.prescription.rxStatus}
                </span>
                <span className="text-xs font-black">{t.prescription.rxStatusVerified}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Doctor's Clinical Note */}
        <div className="mt-4 pt-4 border-t border-stone-100 bg-[#F9FDFB] rounded-2xl p-4 border border-emerald-100/80">
          <div className="flex items-start gap-2.5">
            <HeartPulse className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
            <div>
              <h5 className="text-xs font-bold text-emerald-950 uppercase tracking-wide">
                {t.prescription.physicianInstructionsTitle}
              </h5>
              <p className="text-xs sm:text-sm text-stone-700 mt-1 leading-relaxed">
                &ldquo;{t.prescription.physicianInstructionsText}&rdquo;
              </p>
            </div>
          </div>
        </div>
      </Card>

      {/* Goal Chips Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-black text-stone-900">{t.prescription.directivesTitle}</h2>
          <span className="text-xs text-stone-500">{t.prescription.directivesTapHint}</span>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {goals.map((goal) => (
            <Chip
              key={goal.id}
              label={getGoalLabel(goal)}
              variant={goal.is_active ? 'mint' : 'neutral'}
              active={goal.is_active}
              icon={goal.is_active ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
              onClick={() => handleToggleGoal(goal.id)}
              size="md"
            />
          ))}
        </div>
      </section>

      {/* Two Column Layout on Desktop: Left Daily Target Cards, Right Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left 6 cols: Daily Target Cards with Progress */}
        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-lg font-black text-stone-900">{t.prescription.targetsTitle}</h2>
            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
              {t.prescription.targetsLiveProgress}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Sodium Target */}
            <Card variant="white" className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-700">{t.prescription.sodiumLimit}</span>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                  {Math.round((consumedSodium / sodiumLimit) * 100)}% {t.prescription.sodiumUsed}
                </span>
              </div>
              <div className="text-xl font-black text-stone-900">
                {consumedSodium} <span className="text-xs font-normal text-stone-500">/ {sodiumLimit.toLocaleString()} mg</span>
              </div>
              <ProgressBar current={consumedSodium} max={sodiumLimit} autoStatusColor size="sm" showValues={false} />
              <p className="text-[11px] text-stone-500">
                {Math.max(sodiumLimit - consumedSodium, 0)} {t.prescription.sodiumRemaining}
              </p>
            </Card>

            {/* Added Sugar Cap */}
            <Card variant="white" className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-700">{t.prescription.sugarCap}</span>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                  {Math.round((consumedSugar / sugarLimit) * 100)}% {t.prescription.sodiumUsed}
                </span>
              </div>
              <div className="text-xl font-black text-stone-900">
                {consumedSugar} <span className="text-xs font-normal text-stone-500">/ {sugarLimit} g</span>
              </div>
              <ProgressBar current={consumedSugar} max={sugarLimit} autoStatusColor size="sm" showValues={false} />
              <p className="text-[11px] text-stone-500">{t.prescription.sugarHint}</p>
            </Card>

            {/* Veggie Servings */}
            <Card variant="white" className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-700">{t.prescription.veggieServings}</span>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                  4 / 5 {t.prescription.veggiesDone}
                </span>
              </div>
              <div className="text-xl font-black text-stone-900">
                4 <span className="text-xs font-normal text-stone-500">/ 5 {t.common.portions}</span>
              </div>
              <ProgressBar current={4} max={5} autoStatusColor={false} color="mint" size="sm" showValues={false} />
              <p className="text-[11px] text-stone-500">{t.prescription.veggiesHint}</p>
            </Card>

            {/* Water Target */}
            <Card variant="white" className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-700">{t.prescription.hydrationGlasses}</span>
                <span className="text-xs font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-full">
                  75% {t.prescription.hydrationTarget}
                </span>
              </div>
              <div className="text-xl font-black text-stone-900">
                6 <span className="text-xs font-normal text-stone-500">/ 8 {t.home.glassesCount}</span>
              </div>
              <ProgressBar current={6} max={8} autoStatusColor={false} color="softblue" size="sm" showValues={false} />
              <p className="text-[11px] text-stone-500">{t.prescription.hydrationHint}</p>
            </Card>
          </div>
        </div>

        {/* Right 6 cols: Prescription Checklist */}
        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-lg font-black text-stone-900">{t.prescription.checklistTitle}</h2>
            <span className="text-xs text-stone-500">{t.prescription.checklistSubtitle}</span>
          </div>

          <Card variant="white" className="p-4 sm:p-5 space-y-3">
            {checklistItems.map((item) => {
              const isCompleted = checklistStatus[item.id] ?? false;
              return (
                <div
                  key={item.id}
                  onClick={() => handleToggleCheck(item.id)}
                  className={`flex items-start gap-3.5 p-3 rounded-2xl border-2 transition-colors cursor-pointer select-none ${
                    isCompleted
                      ? 'bg-emerald-50/60 border-emerald-200/80 text-emerald-950'
                      : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100/60'
                  }`}
                >
                  <div className="mt-0.5 shrink-0">
                    {isCompleted ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 fill-emerald-100" />
                    ) : (
                      <Circle className="w-5 h-5 text-stone-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4
                      className={`text-sm font-bold ${
                        isCompleted ? 'line-through text-emerald-900/70' : 'text-stone-900'
                      }`}
                    >
                      {item.title}
                    </h4>
                    <p className="text-xs text-stone-500 mt-0.5 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </Card>
        </div>
      </div>

      {/* Meal Suggestion Carousel / Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-stone-900">
              {t.prescription.recipeIdeasTitle}
            </h2>
            <p className="text-xs text-stone-500">
              {t.prescription.recipeIdeasSubtitle}
            </p>
          </div>
          <span className="text-xs font-semibold text-emerald-700">{t.prescription.verifiedRecipesCount}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {rxSuggestions.map((dish) => (
            <Card
              key={dish.id}
              interactive
              className="p-4 flex flex-col justify-between overflow-hidden group"
            >
              <div>
                <div className="relative w-full h-36 rounded-2xl overflow-hidden border border-stone-200 mb-3 bg-stone-100">
                  <Image
                    src={dish.image_url}
                    alt={dish.title}
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-300"
                    sizes="(max-width: 768px) 100vw, 33vw"
                  />
                  <div className="absolute top-2 left-2 flex flex-wrap gap-1">
                    {dish.tags.map((tag) => (
                      <span
                        key={tag}
                        className="text-[10px] font-bold uppercase tracking-wider bg-stone-900/80 text-white backdrop-blur-xs px-2 py-0.5 rounded-full"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                <h4 className="text-base font-bold text-stone-900 leading-snug line-clamp-2">
                  {getDishTitle(dish)}
                </h4>

                <p className="text-xs text-stone-600 mt-2 bg-stone-50 p-2.5 rounded-xl border border-stone-200/60 leading-relaxed">
                  <Sparkles className="w-3 h-3 text-amber-500 inline mr-1" />
                  {getDishNote(dish)}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between text-xs">
                {/* Only the nutrients this user tracks */}
                <div className="flex flex-wrap items-center gap-1.5 font-semibold text-stone-700">
                  {getPresentNutrients(dish, { language, context: 'report', includeZero: true, keys: trackedNutrients }).map((n) => (
                    <span key={n.def.key} className={`px-1.5 py-0.5 rounded-md border text-[11px] ${n.def.badgeClass}`}>
                      {n.def.key === 'calories' ? `${n.value} ${t.common.calories}` : `${n.label} ${n.value} ${n.unit}`}
                    </span>
                  ))}
                </div>

                <span className="text-emerald-600 font-bold flex items-center gap-0.5 group-hover:translate-x-1 transition-transform">
                  {t.prescription.viewRecipe} <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
