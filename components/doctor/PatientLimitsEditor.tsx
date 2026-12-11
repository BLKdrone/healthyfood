'use client';

import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { DataLayer } from '@/lib/data-layer';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { TRACKED_NUTRIENTS, type NutrientLimit } from '@/lib/nutrition/nutrients';

/** Amounts above this many times the guideline are treated as a typo. */
const MAX_FACTOR = 5;

interface PatientLimitsEditorProps {
  patientId: string;
  /** The patient's current limits (guideline or doctor-set) */
  limits: Record<string, NutrientLimit>;
  /** Nutrients the patient tracks; listed first */
  trackedKeys: string[];
  /** Show the "saved" message (set by the page right after a save) */
  justSaved?: boolean;
  /** Called after a successful save so the page can reload the limits */
  onSaved: () => void;
}

/**
 * Doctor-only editor for one linked patient's daily amounts. An amount equal to the
 * guideline (or Reset) means "use the guideline"; anything else is saved as doctor-set.
 * The page remounts this (via `key`) after a save, so the inputs start from the saved values.
 */
export function PatientLimitsEditor({ patientId, limits, trackedKeys, justSaved, onSaved }: PatientLimitsEditorProps) {
  const { t, language } = useTranslation();
  const locale = language === 'th' ? 'th-TH' : 'en-US';
  const defs = useMemo(() => TRACKED_NUTRIENTS.filter((d) => d.dailyGuide), []);
  const trackedDefs = defs.filter((d) => trackedKeys.includes(d.key));
  const otherDefs = defs.filter((d) => !trackedKeys.includes(d.key));

  const [drafts, setDrafts] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const d of defs) init[d.key] = String(limits[d.key]?.amount ?? d.dailyGuide!.amount);
    return init;
  });
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  // Validation message per nutrient (undefined = fine)
  const errors: Record<string, string | undefined> = {};
  // What would be saved: number = doctor-set, null = back to guideline
  const changes: Record<string, number | null> = {};
  for (const d of defs) {
    const guide = d.dailyGuide!.amount;
    const raw = drafts[d.key].trim();
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n) || n <= 0) {
      errors[d.key] = t.doctorPortal.limitsInvalid;
      continue;
    }
    if (n > guide * MAX_FACTOR) {
      errors[d.key] = t.doctorPortal.limitsTooHigh.replace('{max}', (guide * MAX_FACTOR).toLocaleString(locale));
      continue;
    }
    const target = n === guide ? null : n;
    const current = limits[d.key]?.source === 'doctor' ? limits[d.key].amount : null;
    if (target !== current) changes[d.key] = target;
  }
  const hasErrors = Object.values(errors).some(Boolean);
  const changeCount = Object.keys(changes).length;

  const save = async () => {
    if (hasErrors || changeCount === 0) return;
    setSaving(true);
    setSaveFailed(false);
    const result = await DataLayer.setPatientLimits(patientId, changes);
    setSaving(false);
    if (result.ok) onSaved();
    else setSaveFailed(true);
  };

  const renderRow = (d: (typeof defs)[number]) => {
    const guide = d.dailyGuide!.amount;
    const unit = language === 'th' ? d.unitTh : d.unitEn;
    const label = language === 'th' ? d.labelTh : d.labelEn;
    const n = Number(drafts[d.key]);
    const isDoctorValue = !errors[d.key] && n !== guide;
    const isChanged = d.key in changes;
    const inputId = `limit-${d.key}`;
    const errorId = `${inputId}-error`;
    return (
      <li key={d.key} className="py-3 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex-1 min-w-36">
            <label htmlFor={inputId} className="text-sm font-bold text-stone-900">
              {label}
            </label>
            <p className="text-[11px] text-stone-500">
              {d.dailyGuide!.kind === 'limit' ? t.limits.max : t.limits.goal} · {t.doctorPortal.limitsGuideline}{' '}
              {guide.toLocaleString(locale)} {unit}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div
              className={`flex items-center rounded-xl border-2 bg-white px-2 ${errors[d.key] ? 'border-rose-400' : isChanged ? 'border-sky-400' : 'border-stone-200'
                }`}
            >
              <input
                id={inputId}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={drafts[d.key]}
                onChange={(e) => {
                  setDrafts({ ...drafts, [d.key]: e.target.value });
                  setSaveFailed(false);
                }}
                aria-invalid={Boolean(errors[d.key])}
                aria-describedby={errors[d.key] ? errorId : undefined}
                className="w-20 py-1.5 text-right text-sm font-black text-stone-900 bg-transparent outline-none"
              />
              <span className="pl-1 text-xs font-bold text-stone-500">{unit}</span>
            </div>

            <span
              className={`w-24 text-center text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${isDoctorValue ? 'bg-sky-50 text-sky-800 border-sky-200' : 'bg-stone-50 text-stone-500 border-stone-200'
                }`}
            >
              {isDoctorValue ? t.limits.tagDoctor : t.limits.tagGuideline}
            </span>

            <button
              type="button"
              onClick={() => setDrafts({ ...drafts, [d.key]: String(guide) })}
              disabled={n === guide}
              aria-label={`${t.doctorPortal.limitsReset}: ${label}`}
              className="inline-flex items-center gap-1 text-xs font-bold text-stone-600 hover:text-stone-900 px-2 py-1.5 rounded-xl hover:bg-stone-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.doctorPortal.limitsReset}</span>
            </button>
          </div>
        </div>
        {errors[d.key] && (
          <p id={errorId} className="mt-1 text-[11px] font-bold text-rose-700 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5" /> {errors[d.key]}
          </p>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <Card variant="white" className="p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-700 shrink-0">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-black text-stone-900">{t.doctorPortal.limitsEditTitle}</h2>
            <p className="text-xs text-stone-500">{t.doctorPortal.limitsEditDesc}</p>
          </div>
        </div>

        <ul className="divide-y divide-stone-100">{trackedDefs.map(renderRow)}</ul>

        {otherDefs.length > 0 && (
          <div className="pt-2 border-t-2 border-stone-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
              {t.doctorPortal.limitsOtherNutrients}
            </h3>
            <p className="text-[11px] text-stone-400 mb-2">{t.doctorPortal.limitsNotTracked}</p>
            <ul className="divide-y divide-stone-100">{otherDefs.map(renderRow)}</ul>
          </div>
        )}
      </Card>

      {/* Save bar */}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {justSaved && changeCount === 0 && (
          <p role="status" className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> {t.doctorPortal.limitsSaved}
          </p>
        )}
        {saveFailed && (
          <p role="alert" className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4" /> {t.doctorPortal.limitsSaveFailed}
          </p>
        )}
        {changeCount > 0 && !saveFailed && (
          <p className="text-xs font-bold text-sky-700">{t.doctorPortal.limitsUnsaved}</p>
        )}
        <button
          type="button"
          onClick={save}
          disabled={saving || hasErrors || changeCount === 0}
          className="px-5 py-2.5 rounded-2xl bg-sky-600 text-white text-sm font-black hover:bg-sky-700 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {saving ? t.doctorPortal.limitsSaving : t.doctorPortal.limitsSave}
        </button>
      </div>
    </div>
  );
}
