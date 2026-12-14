'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { formatDateKey } from '@/components/calendar/MealPlannerCalendar';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import { DataLayer } from '@/lib/data-layer';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import type { Meal } from '@/lib/mock-data';

/** The camera page sends this with `detail: true` while someone is taking or scanning a photo. */
export const CAMERA_BUSY_EVENT = 'plate_pal_camera_busy';

/** Other windows send this with `detail: true` when they open and `false` when they close. */
export const DIALOG_OPEN_EVENT = 'plate_pal_dialog_open';
/** Lets the other window finish sliding away first */
const AFTER_DIALOG_MS = 700;

const SNOOZE_KEY = 'plate_pal_intake_snooze_until';
const MINUTE = 60 * 1000;
/** People need time to finish eating, and the same wait applies after "Not finished yet" */
const WAIT_MS = 30 * MINUTE;
/** Nobody remembers how much they ate longer ago than this, so don't keep asking */
const MAX_AGE_MS = 48 * 60 * MINUTE;
/** Patient pages only: never during chat, setup or a doctor's work */
const PAGES = ['/', '/home', '/prescription', '/next-meal', '/login'];

function readSnooze(): number {
  try {
    return Number(localStorage.getItem(SNOOZE_KEY)) || 0;
  } catch {
    return 0;
  }
}

/** Pauses the popup, also across reloads. Returns when the pause ends. */
function startSnooze(): number {
  const until = Date.now() + WAIT_MS;
  try {
    localStorage.setItem(SNOOZE_KEY, String(until));
  } catch {
    // Storage blocked: the pause then lasts until the next page
  }
  return until;
}

/** Asks how much the user ate when a saved meal has waited 30 minutes without an answer. */
export function IntakePopup() {
  return (
    <Suspense fallback={null}>
      <IntakePopupContent />
    </Suspense>
  );
}

function IntakePopupContent() {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useTranslation();
  const [pending, setPending] = useState<Meal[]>([]);
  const [now, setNow] = useState(0);
  const [snoozedUntil, setSnoozedUntil] = useState(0);
  const [isCameraBusy, setIsCameraBusy] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  // Right after saving a meal, Home is about to show the streak window: wait for it to close
  const isCelebrating = useSearchParams().get('celebrate') === 'true';

  const isAllowedPage = PAGES.includes(pathname);

  useEffect(() => {
    if (!isAllowedPage) return;
    let cancelled = false;
    const load = async () => {
      const meals = await DataLayer.getMeals();
      if (cancelled) return;
      setPending(meals.filter((m) => m.status === 'pending_intake'));
      setSnoozedUntil(readSnooze());
      setNow(Date.now());
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    // Sent when a meal is recorded or deleted
    const onAnswered = (e: Event) => {
      const { mealId } = (e as CustomEvent<{ mealId: string }>).detail;
      setPending((prev) => prev.filter((m) => m.id !== mealId));
    };
    load();
    const timer = window.setInterval(() => setNow(Date.now()), MINUTE);
    window.addEventListener('plate_pal_meals_updated', load);
    window.addEventListener('plate_pal_intake_reminder', load);
    window.addEventListener('plate_pal_intake_reminder_cancelled', onAnswered);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('plate_pal_meals_updated', load);
      window.removeEventListener('plate_pal_intake_reminder', load);
      window.removeEventListener('plate_pal_intake_reminder_cancelled', onAnswered);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [pathname, isAllowedPage]);

  useEffect(() => {
    const onBusy = (e: Event) => setIsCameraBusy((e as CustomEvent<boolean>).detail);
    let timer: number | undefined;
    const onDialog = (e: Event) => {
      window.clearTimeout(timer);
      if ((e as CustomEvent<boolean>).detail) setIsDialogOpen(true);
      else timer = window.setTimeout(() => setIsDialogOpen(false), AFTER_DIALOG_MS);
    };
    window.addEventListener(CAMERA_BUSY_EVENT, onBusy);
    window.addEventListener(DIALOG_OPEN_EVENT, onDialog);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(CAMERA_BUSY_EVENT, onBusy);
      window.removeEventListener(DIALOG_OPEN_EVENT, onDialog);
    };
  }, []);

  const waiting = pending
    .filter((m) => {
      const age = now - new Date(m.logged_at).getTime();
      return age >= WAIT_MS && age <= MAX_AGE_MS;
    })
    .sort((a, b) => new Date(b.logged_at).getTime() - new Date(a.logged_at).getTime());
  const meal = waiting[0];
  const others = waiting.length - 1;
  const isOpen = Boolean(meal) && isAllowedPage && !isCameraBusy && !isDialogOpen && !isCelebrating && now >= snoozedUntil;

  const snooze = () => setSnoozedUntil(startSnooze());

  const record = () => {
    // Also pause, so the popup doesn't come back while they are recording
    snooze();
    router.push(`/home?date=${formatDateKey(new Date(meal.logged_at))}&meal=${encodeURIComponent(meal.id)}`);
  };

  return (
    <ResponsiveSheet isOpen={isOpen} onClose={snooze} title={t.home.popupTitle}>
      {meal && (
        <div role="alertdialog" aria-label={t.home.popupTitle} className="space-y-5 pb-2">
          <div className="flex items-center gap-4 p-4 rounded-2xl bg-amber-50 border-2 border-amber-200">
            <span className="text-4xl" aria-hidden="true">
              🍽️
            </span>
            <div className="min-w-0">
              <p className="text-lg font-black text-stone-900 break-words">{meal.title}</p>
              <p className="text-base text-amber-900">
                {t.home.popupDesc.replace('{calories}', (meal.estimated_calories || meal.calories).toLocaleString())}
              </p>
            </div>
          </div>
          {others > 0 && (
            <p className="text-base font-semibold text-stone-700 text-center">
              {(others === 1 ? t.home.popupMoreOne : t.home.popupMoreMany).replace('{count}', String(others))}
            </p>
          )}
          <div className="space-y-3">
            <button
              type="button"
              onClick={record}
              className="w-full min-h-[56px] px-5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-lg font-black cursor-pointer"
            >
              {t.home.confirmIntakeBtn}
            </button>
            <button
              type="button"
              onClick={snooze}
              className="w-full min-h-[52px] px-5 rounded-2xl bg-white hover:bg-stone-50 border-2 border-stone-300 text-stone-800 text-lg font-bold cursor-pointer"
            >
              {t.home.popupLater}
            </button>
          </div>
        </div>
      )}
    </ResponsiveSheet>
  );
}
