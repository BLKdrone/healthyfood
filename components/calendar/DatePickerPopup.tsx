'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Meal } from '@/lib/mock-data';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { formatDateKey } from '@/components/calendar/MealPlannerCalendar';

interface DatePickerPopupProps {
  selectedDate: Date;
  onSelect: (date: Date) => void;
  /** Days with a meal get a small dot */
  meals: Meal[];
  /** What the trigger button shows, e.g. "Today" or "Fri, Dec 11" */
  label: string;
}

/**
 * A date button that opens a month calendar below it (same look as the Next Meal
 * calendar's month view). Future days can't be picked. Closes on pick, Esc, or a
 * click outside.
 */
export function DatePickerPopup({ selectedDate, onSelect, meals, label }: DatePickerPopupProps) {
  const { t, language } = useTranslation();
  const locale = language === 'th' ? 'th-TH' : 'en-US';
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const today = new Date();
  const todayKey = formatDateKey(today);
  const selectedKey = formatDateKey(selectedDate);
  const isCurrentMonth = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();

  // Dates that have at least one meal
  const mealDays = useMemo(() => {
    const set = new Set<string>();
    meals.forEach((m) => {
      const d = new Date(m.logged_at);
      if (!isNaN(d.getTime())) set.add(formatDateKey(d));
    });
    return set;
  }, [meals]);

  // Weekday initials in the current language, Sunday first (Jan 7 2024 was a Sunday)
  const weekdays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) =>
        new Date(2024, 0, 7 + i).toLocaleDateString(locale, { weekday: 'narrow' })
      ),
    [locale]
  );

  const gridDays = useMemo(() => {
    const days: (Date | null)[] = [];
    const first = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    for (let i = 0; i < first; i++) days.push(null);
    for (let d = 1; d <= count; d++) days.push(new Date(month.getFullYear(), month.getMonth(), d));
    return days;
  }, [month]);

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  const toggle = () => {
    if (open) {
      close(false);
      return;
    }
    // Always open on the month of the selected day
    setMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
    setOpen(true);
  };

  // Close on Esc or a click outside
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onPointer = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [open]);

  // Move keyboard focus onto the selected day when the popup opens
  useEffect(() => {
    if (!open || !gridRef.current) return;
    const grid = gridRef.current;
    (
      grid.querySelector<HTMLButtonElement>('[data-selected="true"]') ??
      grid.querySelector<HTMLButtonElement>('[aria-current="date"]')
    )?.focus();
  }, [open]);

  const pick = (d: Date) => {
    onSelect(d);
    close();
  };

  const shiftMonth = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${t.doctorPortal.pickDate}: ${label}`}
        className={`min-w-28 inline-flex items-center justify-center gap-1.5 px-2 h-8 rounded-xl text-sm font-black transition-colors cursor-pointer ${open ? 'bg-emerald-50 text-emerald-900' : 'text-stone-900 hover:bg-stone-100'
          }`}
      >
        <CalendarIcon className="w-3.5 h-3.5 text-emerald-600" />
        {label}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t.doctorPortal.pickDate}
          className="absolute -right-10 top-full mt-2 z-30 w-72 bg-white rounded-3xl border-2 border-stone-200/90 shadow-lg p-4 animate-fadeIn"
        >
          {/* Month navigator */}
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label={t.doctorPortal.prevMonth}
              className="p-1.5 rounded-xl hover:bg-stone-100 text-stone-700 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-extrabold text-stone-900">
              {month.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              disabled={isCurrentMonth}
              aria-label={t.doctorPortal.nextMonth}
              className="p-1.5 rounded-xl hover:bg-stone-100 text-stone-700 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday headers */}
          <div className="grid grid-cols-7 gap-1 text-center mb-1">
            {weekdays.map((w, i) => (
              <span key={i} className="text-[11px] font-bold text-stone-400">
                {w}
              </span>
            ))}
          </div>

          {/* Days */}
          <div ref={gridRef} className="grid grid-cols-7 gap-1">
            {gridDays.map((day, idx) => {
              if (!day) return <div key={`empty-${idx}`} className="h-10" />;
              const key = formatDateKey(day);
              const isSelected = key === selectedKey;
              const isToday = key === todayKey;
              const isFuture = key > todayKey;
              const hasMeals = mealDays.has(key);
              return (
                <button
                  key={key}
                  type="button"
                  disabled={isFuture}
                  onClick={() => pick(day)}
                  aria-current={isToday ? 'date' : undefined}
                  aria-pressed={isSelected}
                  data-selected={isSelected}
                  aria-label={day.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
                  className={`h-10 rounded-xl flex flex-col items-center justify-center text-xs font-bold transition-all ${isFuture
                      ? 'text-stone-300 cursor-not-allowed'
                      : isSelected
                        ? 'bg-emerald-600 text-white shadow-sm cursor-pointer'
                        : isToday
                          ? 'bg-emerald-50 text-emerald-950 border border-emerald-300 font-black cursor-pointer'
                          : 'hover:bg-stone-100 text-stone-800 cursor-pointer'
                    }`}
                >
                  <span>{day.getDate()}</span>
                  {/* Dot = meals logged that day */}
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-0.5 ${hasMeals ? (isSelected ? 'bg-amber-300' : 'bg-emerald-500') : 'bg-transparent'
                      }`}
                  />
                </button>
              );
            })}
          </div>

          {/* Jump to today */}
          {selectedKey !== todayKey && (
            <button
              type="button"
              onClick={() => pick(new Date())}
              className="mt-3 w-full text-xs font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-full transition-colors cursor-pointer"
            >
              {t.doctorPortal.goToToday}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
