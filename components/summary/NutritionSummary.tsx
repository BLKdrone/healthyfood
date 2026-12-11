'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import type { Meal } from '@/lib/mock-data';
import { TRACKED_NUTRIENTS, type NutrientLimit } from '@/lib/nutrition/nutrients';
import {
  computeMealSummary,
  type Highlight,
  type NutrientSummary,
  type SummaryDay,
  type SummaryPeriod,
} from '@/lib/nutrition/summary';

/** Fills "{name}" placeholders in a translated template. */
function fill(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? ''));
}

interface NutritionSummaryProps {
  meals: Meal[];
  limits: Record<string, NutrientLimit>;
  trackedKeys: string[];
  /** Optional heading shown left of the period switch */
  title?: string;
  /**
   * Set by a page that has its own period switch (doctor's patient page: Day / 7 / 30).
   * When given, the built-in 7/30 switch is hidden. Leave out to use the built-in switch.
   */
  period?: SummaryPeriod;
}

/**
 * Overall summary for the last 7 or 30 days: overview numbers, highlights, and one row per
 * tracked nutrient with a small daily bar chart against the daily limit/goal.
 * The same component serves the patient ("My summary") and the doctor (patient page).
 */
export function NutritionSummary({ meals, limits, trackedKeys, title, period: periodProp }: NutritionSummaryProps) {
  const { t, language } = useTranslation();
  const [ownPeriod, setPeriod] = useState<SummaryPeriod>(30);
  const isControlled = periodProp !== undefined;
  const period = periodProp ?? ownPeriod;
  const summary = useMemo(
    () => computeMealSummary(meals, limits, trackedKeys, period),
    [meals, limits, trackedKeys, period]
  );
  const locale = language === 'th' ? 'th-TH' : 'en-US';
  const nutrientLabel = (key: string) => {
    const def = TRACKED_NUTRIENTS.find((d) => d.key === key);
    return def ? (language === 'th' ? def.labelTh : def.labelEn) : key;
  };

  const highlightText = (h: Highlight): string => {
    switch (h.type) {
      case 'over':
        return fill(t.summary.hlOver, { nutrient: nutrientLabel(h.key), count: h.count, days: h.days });
      case 'goalMissed':
        return fill(t.summary.hlGoalMissed, { nutrient: nutrientLabel(h.key), count: h.count, days: h.days });
      case 'goalAll':
        return fill(t.summary.hlGoalAll, { nutrient: nutrientLabel(h.key) });
      case 'allWithin':
        return t.summary.hlAllWithin;
      case 'veggieLow':
        return fill(t.summary.hlVeggieLow, { pct: h.pct });
      case 'veggieGood':
        return fill(t.summary.hlVeggieGood, { pct: h.pct });
    }
  };

  const stats: { label: string; value: string; hint?: string }[] = [
    { label: t.summary.daysLogged, value: `${summary.loggedDays} / ${summary.period}` },
    { label: t.summary.mealsLogged, value: String(summary.mealsLogged) },
    { label: t.summary.intakeRecorded, value: `${summary.mealsConfirmed} / ${summary.mealsLogged}` },
    {
      label: t.summary.avgScore,
      value: summary.avgPortionScore !== null ? summary.avgPortionScore.toFixed(1) : '—',
    },
    {
      label: t.summary.veggieShare,
      value: summary.veggieShare !== null ? `${Math.round(summary.veggieShare)}%` : '—',
      hint: t.summary.veggieTarget,
    },
    {
      label: t.summary.aboveRec,
      value: `${summary.foodsAboveRecommendation} / ${summary.foodsCompared}`,
      hint: t.summary.foodsUnit,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Heading + period switch (hidden when the page controls the period) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {title ? <h2 className="text-lg font-black text-stone-900">{title}</h2> : <span />}
        {!isControlled && (
        <div className="inline-flex rounded-full border-2 border-stone-200 bg-white p-0.5" role="group">
          {([30, 7] as SummaryPeriod[]).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
              className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${period === p ? 'bg-emerald-600 text-white' : 'text-stone-600 hover:bg-stone-100'
                }`}
            >
              {p === 7 ? t.summary.period7 : t.summary.period30}
            </button>
          ))}
        </div>
        )}
      </div>

      {/* Overview numbers */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {stats.map((s) => (
          <Card key={s.label} variant="white" className="p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wide text-stone-500">{s.label}</p>
            <p className="text-xl font-black text-stone-900 tabular-nums">{s.value}</p>
            {s.hint && <p className="text-[10px] text-stone-400">{s.hint}</p>}
          </Card>
        ))}
      </div>

      {summary.loggedDays === 0 ? (
        <Card variant="white" className="p-5 text-center text-sm text-stone-500">
          {t.summary.noData}
        </Card>
      ) : (
        <>
          {/* Highlights: status is always icon + text, never color alone */}
          {summary.highlights.length > 0 && (
            <Card variant="white" className="p-4 space-y-2">
              <h3 className="text-sm font-bold uppercase tracking-wider text-stone-700">{t.summary.highlightsTitle}</h3>
              <ul className="space-y-1.5">
                {summary.highlights.map((h, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-stone-800">
                    {h.tone === 'warning' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <span>{highlightText(h)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* One row per tracked nutrient */}
          <Card variant="white" className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold uppercase tracking-wider text-stone-700">{t.summary.nutrientsTitle}</h3>
              <ChartKey />
            </div>
            {summary.nutrients.map((n) => (
              <NutrientRow
                key={n.key}
                row={n}
                days={summary.days}
                label={nutrientLabel(n.key)}
                unit={(() => {
                  const def = TRACKED_NUTRIENTS.find((d) => d.key === n.key);
                  return def ? (language === 'th' ? def.unitTh : def.unitEn) : '';
                })()}
                period={summary.period}
                locale={locale}
              />
            ))}
          </Card>
        </>
      )}
    </div>
  );
}

/** Small legend for the daily bars: what each color and the dashed line mean. */
function ChartKey() {
  const { t } = useTranslation();
  const items = [
    { swatch: 'bg-emerald-500', label: `${t.summary.keyWithin} / ${t.summary.keyReached}` },
    { swatch: 'bg-rose-500', label: t.summary.keyOver },
    { swatch: 'bg-stone-300', label: t.summary.keyBelow },
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-stone-500">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1">
          <span className={`inline-block w-2.5 h-2.5 rounded-sm ${i.swatch}`} aria-hidden="true" />
          {i.label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1">
        <span className="inline-block w-3 border-t-2 border-dashed border-stone-500" aria-hidden="true" />
        {t.summary.keyLine}
      </span>
    </div>
  );
}

interface NutrientRowProps {
  row: NutrientSummary;
  days: SummaryDay[];
  label: string;
  unit: string;
  period: SummaryPeriod;
  locale: string;
}

/**
 * One nutrient: average vs limit, days over/reached (text = the readable version of the chart),
 * and a daily bar chart with a dashed limit line and a hover/focus readout.
 */
function NutrientRow({ row, days, label, unit, period, locale }: NutrientRowProps) {
  const { t } = useTranslation();
  const [active, setActive] = useState<number | null>(null);
  const { limit } = row;
  const isLimit = limit.kind === 'limit';

  // Scale: leave headroom above the limit line, and fit the tallest day
  const maxValue = Math.max(limit.amount * 1.25, ...row.values.map((v) => v ?? 0));
  const limitPct = (limit.amount / maxValue) * 100;

  const statusText =
    row.daysWithData === 0
      ? t.summary.notEstimated
      : isLimit
        ? row.daysOver > 0
          ? fill(t.summary.overDays, { count: row.daysOver, days: row.daysWithData })
          : fill(t.summary.withinDays, { days: row.daysWithData })
        : fill(t.summary.goalDays, { count: row.daysReached, days: row.daysWithData });
  const isWarning = row.daysWithData > 0 && (isLimit ? row.daysOver > 0 : row.daysReached / row.daysWithData < 0.5);

  const dayLabel = (d: Date) => d.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' });
  const readout =
    active === null
      ? null
      : row.values[active] === null
        ? `${dayLabel(days[active].date)} · ${t.summary.notLogged}`
        : `${dayLabel(days[active].date)} · ${Math.round(row.values[active] as number).toLocaleString()} ${unit}`;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
        <span className="font-bold text-stone-900">{label}</span>
        <span className="font-semibold text-stone-600 tabular-nums">
          {row.average !== null
            ? fill(t.summary.avgOf, {
              avg: Math.round(row.average).toLocaleString(),
              amount: limit.amount.toLocaleString(),
              unit,
            })
            : '—'}
        </span>
      </div>
      <p className={`text-[11px] font-bold flex items-center gap-1 ${isWarning ? 'text-rose-700' : 'text-stone-500'}`}>
        {isWarning && <AlertTriangle className="w-3 h-3" aria-hidden="true" />}
        {statusText}
      </p>

      {/* Daily bars */}
      <div className="relative">
        <div className="h-4 text-[10px] font-semibold text-stone-600 tabular-nums" aria-live="polite">
          {readout}
        </div>
        <div
          role="group"
          aria-label={fill(t.summary.chartLabel, { nutrient: label, period })}
          className={`relative flex items-end h-14 border-b border-stone-200 ${period === 30 ? 'gap-px' : 'gap-0.5'}`}
          onMouseLeave={() => setActive(null)}
        >
          {/* Limit / goal reference line */}
          <div
            className="absolute left-0 right-0 border-t-2 border-dashed border-stone-500/70 pointer-events-none"
            style={{ bottom: `${limitPct}%` }}
            aria-hidden="true"
          />
          {row.values.map((value, i) => {
            const over = value !== null && value > limit.amount;
            const reached = value !== null && value >= limit.amount;
            const barColor =
              value === null
                ? ''
                : isLimit
                  ? over
                    ? 'bg-rose-500'
                    : 'bg-emerald-500'
                  : reached
                    ? 'bg-emerald-500'
                    : 'bg-stone-300';
            const name =
              value === null
                ? `${dayLabel(days[i].date)}: ${t.summary.notLogged}`
                : `${dayLabel(days[i].date)}: ${Math.round(value).toLocaleString()} ${unit}`;
            return (
              // The whole column is the hover/focus target, bigger than the bar itself
              <div
                key={days[i].dateKey}
                tabIndex={0}
                aria-label={name}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                className={`relative flex-1 h-full flex items-end justify-center outline-none rounded-sm focus-visible:ring-2 focus-visible:ring-sky-400 ${active === i ? 'bg-stone-100' : ''
                  }`}
              >
                {value === null ? (
                  <span className="mb-0.5 w-1 h-1 rounded-full bg-stone-300" aria-hidden="true" />
                ) : (
                  <span
                    className={`w-full max-w-6 rounded-t ${barColor}`}
                    style={{ height: `${Math.max((value / maxValue) * 100, value > 0 ? 3 : 0)}%` }}
                    aria-hidden="true"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
