'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { ArrowLeft, ChevronLeft, ChevronRight, Clock, MessageCircle } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Mascot } from '@/components/mascot/Mascot';
import { PortionCard } from '@/components/ui/PortionCard';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { NutritionSummary } from '@/components/summary/NutritionSummary';
import { DatePickerPopup } from '@/components/calendar/DatePickerPopup';
import { PatientLimitsEditor } from '@/components/doctor/PatientLimitsEditor';
import type { SummaryPeriod } from '@/lib/nutrition/summary';
import { DataLayer } from '@/lib/data-layer';
import type { Meal, Profile } from '@/lib/mock-data';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import {
  TRACKED_NUTRIENTS,
  normalizeTrackedKeys,
  sumNutrientMaps,
  type NutrientLimit,
} from '@/lib/nutrition/nutrients';

/** Read-only view of one linked patient's day: nutrient bars against their limits, and their meals. */
type PatientView = 'day' | 'limits' | SummaryPeriod;

/** Reads ?view=30|7|day|limits (used by the chat's ⋮ menu); defaults to 30 days. */
function parseView(value: string | null): PatientView {
  if (value === 'day' || value === 'limits') return value;
  if (value === '7') return 7;
  return 30;
}

// useSearchParams needs a Suspense boundary (see Next.js docs: use-search-params)
export default function PatientDayPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-3">
          <div className="h-8 w-40 rounded-xl bg-stone-200 animate-pulse" />
          <div className="h-48 rounded-3xl bg-stone-100 animate-pulse" />
        </div>
      }
    >
      <PatientDayContent />
    </Suspense>
  );
}

function PatientDayContent() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { t, language } = useTranslation();
  // undefined = loading, null = no access
  const [patient, setPatient] = useState<Profile | null | undefined>(undefined);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [limits, setLimits] = useState<Record<string, NutrientLimit>>({});
  const [date, setDate] = useState<Date>(() => new Date());
  // One switch for everything: 30 days / 7 days (summary), a single day, or editing limits
  const [view, setView] = useState<PatientView>(() => parseView(searchParams.get('view')));
  // Bumped after a save so the limits editor starts again from the saved values
  const [limitsVersion, setLimitsVersion] = useState(0);
  const [limitsJustSaved, setLimitsJustSaved] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);

  const reloadLimits = async () => {
    if (!patient) return;
    setLimits(await DataLayer.getPatientLimits(patient));
    setLimitsVersion((v) => v + 1);
    setLimitsJustSaved(true);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const profile = await DataLayer.getPatientProfile(id);
      if (cancelled) return;
      if (!profile) {
        setPatient(null);
        return;
      }
      const [patientMeals, patientLimits, unreadByPatient] = await Promise.all([
        DataLayer.getPatientMeals(id),
        DataLayer.getPatientLimits(profile),
        DataLayer.getUnreadChatByPatient(),
      ]);
      if (cancelled) return;
      setPatient(profile);
      setMeals(patientMeals);
      setLimits(patientLimits);
      setUnreadChat(unreadByPatient[id] ?? 0);
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const dayMeals = useMemo(() => DataLayer.filterMealsByDate(meals, date), [meals, date]);
  const confirmedTotals = useMemo(
    () => sumNutrientMaps(dayMeals.filter((m) => m.status !== 'pending_intake')),
    [dayMeals]
  );
  const pendingCount = dayMeals.filter((m) => m.status === 'pending_intake').length;
  const tracked = normalizeTrackedKeys(patient?.tracked_nutrients);

  const shiftDay = (days: number) => {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    setDate(next);
  };
  const isToday = date.toDateString() === new Date().toDateString();
  const dateLabel = date.toLocaleDateString(language === 'th' ? 'th-TH' : 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const backLink = (
    <Link
      href="/doctor"
      className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 hover:text-sky-900"
    >
      <ArrowLeft className="w-3.5 h-3.5" /> {t.doctorPortal.backToPatients}
    </Link>
  );

  if (patient === undefined) {
    return (
      <div className="space-y-3">
        <div className="h-8 w-40 rounded-xl bg-stone-200 animate-pulse" />
        <div className="h-48 rounded-3xl bg-stone-100 animate-pulse" />
      </div>
    );
  }

  if (patient === null) {
    return (
      <div className="space-y-4">
        {backLink}
        <Card variant="white" className="p-6 text-center text-sm font-semibold text-stone-600">
          {t.doctorPortal.noAccess}
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fadeIn">
      {backLink}

      {/* Patient header + date switcher */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border-2 border-emerald-200 flex items-center justify-center p-1">
            <Mascot expression={patient.avatar_mascot || 'happy'} size="sm" />
          </div>
          <h1 className="text-2xl font-black text-stone-900 min-w-0 truncate">{patient.display_name}</h1>
          {/* Chat with this patient (red number = unread messages) */}
          <Link
            href={`/doctor/patients/${patient.id}/chat`}
            className="relative shrink-0 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-2 border-emerald-200 px-3 py-1.5 rounded-full"
          >
            <MessageCircle className="w-4 h-4" /> {t.chat.chatButton}
            {unreadChat > 0 && (
              <span className="min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center">
                <span className="sr-only">{t.chat.unread.replace('{count}', String(unreadChat))}</span>
                <span aria-hidden="true">{unreadChat > 99 ? '99+' : unreadChat}</span>
              </span>
            )}
          </Link>
        </div>

        {/* One switch: 30 days / 7 days / Day / Limits */}
        <div className="inline-flex self-start sm:self-auto rounded-full border-2 border-stone-200 bg-white p-0.5" role="group">
          {([30, 7, 'day', 'limits'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => {
                setView(v);
                setLimitsJustSaved(false);
              }}
              className={`px-3 sm:px-4 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${view === v ? 'bg-sky-600 text-white' : 'text-stone-600 hover:bg-stone-100'
                }`}
            >
              {v === 'day'
                ? t.summary.tabDay
                : v === 'limits'
                  ? t.doctorPortal.tabLimits
                  : v === 7
                    ? t.summary.period7
                    : t.summary.period30}
            </button>
          ))}
        </div>
      </header>

      {view === 'limits' ? (
        <PatientLimitsEditor
          key={limitsVersion}
          patientId={patient.id}
          limits={limits}
          trackedKeys={tracked}
          justSaved={limitsJustSaved}
          onSaved={reloadLimits}
        />
      ) : view !== 'day' ? (
        <NutritionSummary
          meals={meals}
          limits={limits}
          trackedKeys={tracked}
          title={t.summary.patientTitle}
          period={view}
        />
      ) : (
        <>
          {/* Date switcher */}
          <div className="flex justify-end">
            <div className="flex items-center gap-2 bg-white rounded-2xl border-2 border-stone-200 p-1">
              <button
                type="button"
                onClick={() => shiftDay(-1)}
                aria-label={t.doctorPortal.prevDay}
                className="w-8 h-8 rounded-xl hover:bg-stone-100 flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {/* Click the date to pick any day from a month calendar */}
              <DatePickerPopup
                selectedDate={date}
                onSelect={setDate}
                meals={meals}
                label={isToday ? t.doctorPortal.todayLabel : dateLabel}
              />
              <button
                type="button"
                onClick={() => shiftDay(1)}
                disabled={isToday}
                aria-label={t.doctorPortal.nextDay}
                className="w-8 h-8 rounded-xl hover:bg-stone-100 flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Daily bars: the patient's tracked nutrients against the patient's limits */}
          <Card variant="white" className="p-5 space-y-3.5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-stone-700">{t.doctorPortal.dailyTitle}</h2>
            {TRACKED_NUTRIENTS.filter((def) => tracked.includes(def.key) && limits[def.key]).map((def) => {
              const limit = limits[def.key];
              return (
                <ProgressBar
                  key={def.key}
                  label={`${language === 'th' ? def.labelTh : def.labelEn}${limit.source === 'doctor' ? ' ✎' : ''}`}
                  current={confirmedTotals[def.key] ?? 0}
                  max={limit.amount}
                  unit={language === 'th' ? def.unitTh : def.unitEn}
                  autoStatusColor={limit.kind === 'limit'}
                  color="green"
                />
              );
            })}
            {pendingCount > 0 && (
              <p className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> {pendingCount} {t.doctorPortal.awaitingIntake}
              </p>
            )}
          </Card>

          {/* Meals of the day (read-only) */}
          <section className="space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-stone-700">{t.doctorPortal.mealsTitle}</h2>
            {dayMeals.length === 0 ? (
              <Card variant="white" className="p-5 text-center text-sm text-stone-500">
                {t.doctorPortal.noMealsThisDay}
              </Card>
            ) : (
              dayMeals.map((meal) => (
                <PortionCard key={meal.id} meal={meal} readOnly trackedNutrientKeys={tracked} />
              ))
            )}
          </section>
        </>
      )}
    </div>
  );
}
