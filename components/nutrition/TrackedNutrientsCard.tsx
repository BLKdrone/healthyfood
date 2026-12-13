'use client';

import React from 'react';
import { Activity, CheckCircle, Lock } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { TRACKED_NUTRIENTS } from '@/lib/nutrition/nutrients';

interface TrackedNutrientsCardProps {
  trackedKeys: string[];
  onToggle: (key: string) => void | Promise<void>;
  disabled?: boolean;
}

/**
 * Interactive chip selector for choosing which nutrients appear across Home, scans, and My Plan.
 * Calories stays locked on so daily energy balance is always visible.
 */
export function TrackedNutrientsCard({
  trackedKeys,
  onToggle,
  disabled = false,
}: TrackedNutrientsCardProps) {
  const { t, language } = useTranslation();

  return (
    <Card variant="white" className="p-5 border-2 border-stone-200/90 shadow-sm">
      <div className="flex items-center gap-2 mb-1">
        <Activity className="w-4 h-4 text-emerald-600" />
        <h3 className="text-sm font-bold uppercase tracking-wider text-stone-700">
          {t.login.trackedNutrientsTitle}
        </h3>
      </div>
      <p className="text-xs text-stone-500 mb-3">{t.login.trackedNutrientsDesc}</p>
      <div className="flex flex-wrap gap-2">
        {TRACKED_NUTRIENTS.map((def) => {
          const isOn = trackedKeys.includes(def.key);
          const isLocked = def.key === 'calories';
          const label = language === 'th' ? def.labelTh : def.labelEn;
          return (
            <button
              key={def.key}
              type="button"
              disabled={isLocked || disabled}
              aria-pressed={isOn}
              onClick={() => onToggle(def.key)}
              title={isLocked ? t.login.trackedNutrientsAlwaysOn : undefined}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full border-2 text-xs font-bold transition-colors ${
                isOn ? def.badgeClass : 'bg-white text-stone-400 border-stone-200 hover:border-stone-300'
              } ${isLocked || disabled ? 'cursor-default' : 'cursor-pointer'}`}
            >
              {isOn ? (
                <CheckCircle className="w-3.5 h-3.5" />
              ) : (
                <span className="w-3.5 h-3.5 rounded-full border-2 border-stone-300" />
              )}
              {label}
              {isLocked && <Lock className="w-3 h-3 opacity-60" />}
            </button>
          );
        })}
      </div>
    </Card>
  );
}
