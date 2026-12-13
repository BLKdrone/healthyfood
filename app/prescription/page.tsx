'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Circle, Lightbulb, MessageCircle, Stethoscope } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { DataLayer } from '@/lib/data-layer';
import type { Goal, Profile, RxSuggestion } from '@/lib/mock-data';
import { TrackedNutrientsCard } from '@/components/nutrition/TrackedNutrientsCard';
import { DuolingoTimeline } from '@/components/journey/DuolingoTimeline';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import {
  TRACKED_NUTRIENTS,
  getPresentNutrients,
  normalizeTrackedKeys,
  sumNutrientMaps,
  type NutrientLimit,
} from '@/lib/nutrition/nutrients';

const GOAL_LABELS_TH: Record<string, string> = {
  lower_sodium: 'ลดโซเดียม',
  control_blood_sugar: 'ควบคุมน้ำตาลในเลือด',
  maintain_weight: 'รักษาน้ำหนักตัว',
  increase_fiber: 'เพิ่มใยอาหาร',
};

const DISH_TITLES_TH: Record<string, string> = {
  'rx-1': 'แซลมอนซอสส้มกับหน่อไม้ฝรั่ง',
  'rx-2': 'โบวล์เต้าหู้กรอบรสเลมอนกับถั่วแระญี่ปุ่น',
  'rx-3': 'ไก่งวงอบสมุนไพรกับมันหวานบด',
};

interface PlanData {
  profile: Profile;
  currentStreak: number;
  isSubscription: boolean;
  trackedKeys: string[];
  limits: Record<string, NutrientLimit>;
  /** Confirmed intake today, summed across meals */
  eatenToday: Record<string, number>;
  /** The linked doctor and their pinned chat note, or null when no doctor is linked */
  doctor: { name: string; note: string } | null;
}

/** A patient's food plan: their linked doctor, the doctor's pinned note, and today's amounts. */
export default function PrescriptionPage() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const [plan, setPlan] = useState<PlanData | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const profile = await DataLayer.getProfile();
      if (cancelled) return;
      // This page is for patients. Doctors work from their patient list.
      if (profile.role === 'doctor') {
        router.replace('/doctor');
        return;
      }
      const [limits, meals, chat, savedGoals] = await Promise.all([
        DataLayer.getNutrientLimits(),
        DataLayer.getMeals(),
        DataLayer.getMyChat(),
        DataLayer.getGoals(),
      ]);
      const note = chat ? await DataLayer.getChatPin(chat.myId, chat.doctorId) : '';
      if (cancelled) return;
      setGoals(savedGoals);
      const streakInfo = DataLayer.calculateStreak(meals, profile);
      setPlan({
        profile,
        currentStreak: streakInfo.currentStreak,
        isSubscription: profile.plan === 'subscription',
        trackedKeys: normalizeTrackedKeys(profile.tracked_nutrients),
        limits,
        // Only today's meals, and only once the user confirmed what they ate
        eatenToday: sumNutrientMaps(
          DataLayer.filterMealsByDate(meals, new Date()).filter((m) => m.status !== 'pending_intake')
        ),
        doctor: chat ? { name: chat.doctorName, note } : null,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleToggleGoal = async (id: string) => {
    setGoals(await DataLayer.toggleGoal(id));
  };

  const handleToggleNutrient = async (key: string) => {
    if (!plan || key === 'calories') return;
    const next = plan.trackedKeys.includes(key)
      ? plan.trackedKeys.filter((k) => k !== key)
      : [...plan.trackedKeys, key];
    const normalized = normalizeTrackedKeys(next);
    setPlan((prev) => (prev ? { ...prev, trackedKeys: normalized } : prev));
    const updated = await DataLayer.updateProfile({ tracked_nutrients: normalized });
    setPlan((prev) =>
      prev
        ? { ...prev, profile: updated, trackedKeys: normalizeTrackedKeys(updated.tracked_nutrients) }
        : prev
    );
  };

  if (!plan) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-48 rounded-xl bg-stone-200 animate-pulse" />
        <div className="h-36 rounded-3xl bg-stone-100 animate-pulse" />
        <div className="h-48 rounded-3xl bg-stone-100 animate-pulse" />
      </div>
    );
  }

  const formatAmount = (n: number) => (Math.round(n * 10) / 10).toLocaleString();

  // The nutrients this user tracks, plus anything their doctor set (so a doctor's limit is never hidden)
  const targets = TRACKED_NUTRIENTS.filter((def) => {
    const limit = plan.limits[def.key];
    return limit && (limit.source === 'doctor' || plan.trackedKeys.includes(def.key));
  }).map((def) => {
    const limit = plan.limits[def.key];
    const eaten = plan.eatenToday[def.key] ?? 0;
    const difference = limit.amount - eaten;
    const unit = language === 'th' ? def.unitTh : def.unitEn;
    const isOver = limit.kind === 'limit' && difference < 0;
    const template =
      limit.kind === 'goal'
        ? difference > 0
          ? t.prescription.amountToGo
          : t.prescription.goalReached
        : isOver
          ? t.prescription.amountOver
          : t.prescription.amountLeft;
    return {
      key: def.key,
      label: language === 'th' ? def.labelTh : def.labelEn,
      unit,
      eaten,
      limit,
      isOver,
      status: template.replace('{amount}', formatAmount(Math.abs(difference))).replace('{unit}', unit),
    };
  });

  const tips = [
    { title: t.prescription.tips.plateTitle, desc: t.prescription.tips.plateDesc },
    { title: t.prescription.tips.sodiumTitle, desc: t.prescription.tips.sodiumDesc },
    { title: t.prescription.tips.scanTitle, desc: t.prescription.tips.scanDesc },
    { title: t.prescription.tips.waterTitle, desc: t.prescription.tips.waterDesc },
  ];

  const getGoalLabel = (goal: Goal) =>
    language === 'th' ? GOAL_LABELS_TH[goal.goal_key] ?? goal.label : goal.label;

  const getDishTitle = (dish: RxSuggestion) =>
    language === 'th' ? DISH_TITLES_TH[dish.id] ?? dish.title : dish.title;

  return (
    <div className="space-y-6 sm:space-y-8 animate-fadeIn">
      <header>
        <h1 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">{t.prescription.title}</h1>
        <p className="text-sm sm:text-base text-stone-600 mt-1">{t.prescription.subtitle}</p>
      </header>

      {/* The linked doctor and their pinned note, or a way to connect one */}
      {plan.doctor ? (
        <Card variant="white" className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-sky-50 border-2 border-sky-200 flex items-center justify-center shrink-0">
              <Stethoscope className="w-7 h-7 text-sky-700" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-stone-600">{t.prescription.doctorLabel}</p>
              <h2 className="text-lg sm:text-xl font-black text-stone-900 break-words">
                {plan.doctor.name || t.chat.yourDoctor}
              </h2>
            </div>
          </div>

          <div className="rounded-2xl bg-sky-50/70 border border-sky-200 p-4">
            <h3 className="text-sm font-bold text-sky-950">{t.prescription.doctorNoteTitle}</h3>
            {plan.doctor.note ? (
              <p className="text-base text-stone-800 mt-1 leading-relaxed whitespace-pre-wrap break-words">
                {plan.doctor.note}
              </p>
            ) : (
              <p className="text-base text-stone-600 mt-1">{t.prescription.doctorNoteEmpty}</p>
            )}
          </div>

          <Link
            href="/chat"
            className="flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-2xl bg-sky-700 hover:bg-sky-800 text-white text-base font-bold transition-colors"
          >
            <MessageCircle className="w-5 h-5" /> {t.prescription.openChat}
          </Link>
        </Card>
      ) : (
        <Card variant="white" className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-stone-100 border-2 border-stone-200 flex items-center justify-center shrink-0">
              <Stethoscope className="w-7 h-7 text-stone-500" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="text-lg sm:text-xl font-black text-stone-900">{t.prescription.noDoctorTitle}</h2>
              <p className="text-base text-stone-600">{t.prescription.noDoctorDesc}</p>
              {!plan.isSubscription && (
                <p className="text-sm text-stone-600">{t.doctor.subscriptionRequired}</p>
              )}
            </div>
          </div>
          <Link
            href="/login#my-doctor"
            className="flex items-center justify-center min-h-[48px] px-5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-bold transition-colors"
          >
            {t.prescription.connectDoctor}
          </Link>
        </Card>
      )}

      {/* Today's amounts, each marked with who set it */}
      <section className="space-y-3">
        <h2 className="text-lg sm:text-xl font-black text-stone-900">{t.prescription.targetsTitle}</h2>
        <TrackedNutrientsCard
          trackedKeys={plan.trackedKeys}
          onToggle={handleToggleNutrient}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {targets.map((target) => (
            <Card key={target.key} variant="white" className="p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-stone-900">{target.label}</h3>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                    target.limit.source === 'doctor'
                      ? 'bg-sky-50 text-sky-900 border-sky-200'
                      : 'bg-stone-50 text-stone-600 border-stone-200'
                  }`}
                >
                  {target.limit.source === 'doctor' ? t.prescription.setByDoctor : t.prescription.generalGuideline}
                </span>
              </div>
              <p className="text-2xl font-black text-stone-900">
                {formatAmount(target.eaten)}{' '}
                <span className="text-sm font-normal text-stone-600">
                  / {formatAmount(target.limit.amount)} {target.unit}
                </span>
              </p>
              <ProgressBar
                current={target.eaten}
                max={target.limit.amount}
                autoStatusColor={target.limit.kind === 'limit'}
                color="mint"
                size="md"
                showValues={false}
              />
              <p className={`text-sm font-semibold ${target.isOver ? 'text-rose-700' : 'text-stone-600'}`}>
                {target.status}
              </p>
            </Card>
          ))}
        </div>
      </section>

      {/* Duolingo-style healthy journey timeline */}
      <DuolingoTimeline profile={plan.profile} currentStreak={plan.currentStreak} />

      {/* {goals.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-stone-900">{t.prescription.goalsTitle}</h2>
            <p className="text-sm text-stone-600">{t.prescription.goalsTapHint}</p>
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
      )} */}

      {/* <section className="space-y-3">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-stone-900">{t.prescription.tipsTitle}</h2>
          <p className="text-sm text-stone-600">{t.prescription.tipsSubtitle}</p>
        </div>
        <Card variant="white" className="p-5">
          <ul className="space-y-4">
            {tips.map((tip) => (
              <li key={tip.title} className="flex items-start gap-3">
                <Lightbulb className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-bold text-stone-900">{tip.title}</h3>
                  <p className="text-sm text-stone-600 mt-0.5">{tip.desc}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </section> */}

      {/* <section className="space-y-3">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-stone-900">{t.prescription.mealIdeasTitle}</h2>
          <p className="text-sm text-stone-600">{t.prescription.mealIdeasSubtitle}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {DataLayer.getRxSuggestions().map((dish) => (
            <Card key={dish.id} variant="white" className="p-4 space-y-3">
              <div className="relative w-full h-36 rounded-2xl overflow-hidden border border-stone-200 bg-stone-100">
                <Image
                  src={dish.image_url}
                  alt={getDishTitle(dish)}
                  fill
                  className="object-cover"
                  sizes="(max-width: 768px) 100vw, 33vw"
                />
              </div>
              <h3 className="text-base font-bold text-stone-900 leading-snug">{getDishTitle(dish)}</h3>*/}
              {/* Only the nutrients this user tracks */}
              {/*<div className="flex flex-wrap gap-1.5">
                {getPresentNutrients(dish, {
                  language,
                  context: 'report',
                  includeZero: true,
                  keys: plan.trackedKeys,
                }).map((n) => (
                  <span
                    key={n.def.key}
                    className={`px-2 py-0.5 rounded-md border text-xs font-semibold ${n.def.badgeClass}`}
                  >
                    {n.def.key === 'calories' ? `${n.value} ${t.common.calories}` : `${n.label} ${n.value} ${n.unit}`}
                  </span>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </section> */}
    </div>
  );
}
