'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Clock, MessageCircle, PauseCircle, Stethoscope } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Mascot } from '@/components/mascot/Mascot';
import { DataLayer, type PatientSummary } from '@/lib/data-layer';
import type { Profile } from '@/lib/mock-data';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { TRACKED_NUTRIENTS, normalizeTrackedKeys } from '@/lib/nutrition/nutrients';
import { computeMealSummary, type MealSummary } from '@/lib/nutrition/summary';

/** Doctor's list of linked patients, with today's calories and any limits already exceeded. */
export default function DoctorPatientsPage() {
  const { t, language } = useTranslation();
  const [me, setMe] = useState<Profile | null>(null);
  const [patients, setPatients] = useState<PatientSummary[] | null>(null);
  // 7-day overview per patient (loaded after the list, one request per patient)
  const [weekly, setWeekly] = useState<Record<string, MealSummary>>({});
  // Unread chat messages per patient
  const [unread, setUnread] = useState<Record<string, number>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const profile = await DataLayer.getProfile();
      if (cancelled) return;
      setMe(profile);
      const [list, unreadByPatient] =
        profile.role === 'doctor'
          ? await Promise.all([DataLayer.getMyPatients(), DataLayer.getUnreadChatByPatient()])
          : [[], {}];
      if (cancelled) return;
      setPatients(list);
      setUnread(unreadByPatient);

      const visible = list.filter((p) => p.profile);
      const allMeals = await Promise.all(visible.map((p) => DataLayer.getPatientMeals(p.id)));
      if (cancelled) return;
      const next: Record<string, MealSummary> = {};
      visible.forEach((p, i) => {
        next[p.id] = computeMealSummary(allMeals[i], p.limits, normalizeTrackedKeys(p.profile?.tracked_nutrients), 7);
      });
      setWeekly(next);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const formatDateTime = (iso: string) =>
    new Date(iso).toLocaleString(language === 'th' ? 'th-TH' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  if (!me || patients === null) {
    return (
      <div className="space-y-3">
        <div className="h-10 w-48 rounded-xl bg-stone-200 animate-pulse" />
        <div className="h-28 rounded-3xl bg-stone-100 animate-pulse" />
        <div className="h-28 rounded-3xl bg-stone-100 animate-pulse" />
      </div>
    );
  }

  if (me.role !== 'doctor') {
    return (
      <Card variant="white" className="p-6 text-center text-sm font-semibold text-stone-600">
        {t.doctorPortal.notDoctor}
      </Card>
    );
  }

  return (
    <div className="space-y-5 animate-fadeIn">
      <header className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-sky-50 border-2 border-sky-200 flex items-center justify-center">
          <Stethoscope className="w-5 h-5 text-sky-700" />
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-black text-stone-900">{t.doctorPortal.title}</h1>
          <p className="text-xs text-stone-500">{t.doctorPortal.subtitle}</p>
        </div>
        {/* Doctors can still track their own meals; ?me=1 stops the home page sending them back here */}
        <Link
          href="/home?me=1"
          className="shrink-0 inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-full"
        >
          {t.summary.myOwnMeals} <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      </header>

      {patients.length === 0 ? (
        <Card variant="white" className="p-6 space-y-3 text-center">
          <p className="text-sm font-semibold text-stone-600">{t.doctorPortal.noPatients}</p>
          <span className="inline-block text-2xl font-black tracking-widest text-sky-900 bg-sky-50 border-2 border-sky-200 rounded-2xl px-4 py-2">
            {me.doctor_code ?? '—'}
          </span>
        </Card>
      ) : (
        <div className="space-y-3">
          {patients.map((patient) => {
            // Access paused: the database hides patients who are not on the subscription plan.
            if (!patient.profile) {
              return (
                <Card key={patient.id} variant="white" className="p-4 flex items-center gap-3 opacity-80">
                  <PauseCircle className="w-8 h-8 text-stone-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-stone-700">{t.doctorPortal.accessPaused}</p>
                    <p className="text-[11px] text-stone-500">
                      {t.doctor.linkedSince} {new Date(patient.linkedAt).toLocaleDateString()}
                    </p>
                  </div>
                </Card>
              );
            }

            const profile = patient.profile;
            const tracked = normalizeTrackedKeys(profile.tracked_nutrients);
            const calories = patient.todayTotals.calories ?? 0;
            const calorieLimit = patient.limits.calories?.amount ?? 0;
            const overLimit = TRACKED_NUTRIENTS.filter((def) => {
              const limit = patient.limits[def.key];
              return (
                tracked.includes(def.key) &&
                limit?.kind === 'limit' &&
                (patient.todayTotals[def.key] ?? 0) > limit.amount
              );
            }).map((def) => (language === 'th' ? def.labelTh : def.labelEn));

            return (
              <Link key={patient.id} href={`/doctor/patients/${patient.id}`} className="block group">
                <Card variant="white" className="p-4 flex items-center gap-4 group-hover:border-sky-300 transition-colors">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 border-2 border-emerald-200 flex items-center justify-center p-1 shrink-0">
                    <Mascot expression={profile.avatar_mascot || 'happy'} size="sm" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <p className="text-base font-black text-stone-900 truncate">{profile.display_name}</p>
                      {(unread[patient.id] ?? 0) > 0 && (
                        <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-black text-white bg-rose-500 px-2 py-0.5 rounded-full">
                          <MessageCircle className="w-3 h-3" />
                          {t.chat.unread.replace('{count}', String(unread[patient.id]))}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-stone-500 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {patient.lastMealAt
                        ? `${t.doctorPortal.lastMeal} ${formatDateTime(patient.lastMealAt)}`
                        : t.doctorPortal.noMealsYet}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      <span className="px-2 py-0.5 rounded-md border bg-orange-50 text-orange-800 border-orange-200">
                        {t.doctorPortal.todayLabel}: {calories.toLocaleString()} / {calorieLimit.toLocaleString()} kcal
                      </span>
                      {overLimit.length > 0 ? (
                        <span className="px-2 py-0.5 rounded-md border bg-rose-50 text-rose-700 border-rose-200">
                          {t.doctorPortal.overLimit} {overLimit.join(', ')}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md border bg-emerald-50 text-emerald-700 border-emerald-200">
                          {t.doctorPortal.allWithin}
                        </span>
                      )}
                    </div>
                    {weekly[patient.id] && (() => {
                      const week = weekly[patient.id];
                      const overWeek = week.nutrients
                        .filter((n) => n.limit.kind === 'limit' && n.daysOver > 0)
                        .map((n) => {
                          const def = TRACKED_NUTRIENTS.find((d) => d.key === n.key);
                          const name = def ? (language === 'th' ? def.labelTh : def.labelEn) : n.key;
                          return `${name} ${n.daysOver}/${n.daysWithData}`;
                        });
                      return (
                        <p className="text-[11px] font-semibold text-stone-500">
                          {t.summary.listLine.replace('{logged}', String(week.loggedDays))}
                          {overWeek.length > 0 && (
                            <span className="text-rose-700"> · {t.summary.listOver.replace('{list}', overWeek.join(', '))}</span>
                          )}
                        </p>
                      );
                    })()}
                  </div>

                  <ChevronRight className="w-5 h-5 text-stone-400 group-hover:text-sky-600 shrink-0" />
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
