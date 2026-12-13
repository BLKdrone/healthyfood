'use client';

import React from 'react';
import { Award, Check, Compass, Crown, Flame, Lock, Sparkles, Star, Target, Utensils, Zap } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Mascot } from '@/components/mascot/Mascot';
import { levelFromXp } from '@/lib/data-layer';
import type { Profile } from '@/lib/mock-data';
import { useTranslation } from '@/lib/i18n/LanguageContext';

interface DuolingoTimelineProps {
  profile: Profile;
  currentStreak: number;
}

const STAGE_CONFIG = [
  { xpRequired: 0, icon: Utensils, offsetPct: 24, accent: 'bg-emerald-500 border-emerald-700' },
  { xpRequired: 250, icon: Compass, offsetPct: 76, accent: 'bg-teal-500 border-teal-700' },
  { xpRequired: 500, icon: Target, offsetPct: 26, accent: 'bg-sky-500 border-sky-700' },
  { xpRequired: 750, icon: Award, offsetPct: 74, accent: 'bg-amber-500 border-amber-700' },
  { xpRequired: 1000, icon: Sparkles, offsetPct: 24, accent: 'bg-orange-500 border-orange-700' },
  { xpRequired: 1250, icon: Crown, offsetPct: 76, accent: 'bg-violet-500 border-violet-700' },
] as const;

const ROW_HEIGHT = 104;

/**
 * Duolingo-style winding milestone path showing how far the user has progressed
 * across Plate Pal's XP levels and what stage comes next.
 */
export function DuolingoTimeline({ profile, currentStreak }: DuolingoTimelineProps) {
  const { t } = useTranslation();
  const xp = Math.max(0, profile.xp ?? 0);
  const { level } = levelFromXp(xp);
  const activeIndex = Math.min(level - 1, STAGE_CONFIG.length - 1);
  const isMaxStage = level >= STAGE_CONFIG.length;
  const xpIntoStage = xp % 250;
  const xpToNext = isMaxStage ? 0 : 250 - xpIntoStage;
  const stagePercent = isMaxStage ? 100 : Math.round((xpIntoStage / 250) * 100);
  const nextStageTitle = !isMaxStage
    ? t.prescription.journey.stages[activeIndex + 1]?.title ?? ''
    : '';

  const totalHeight = STAGE_CONFIG.length * ROW_HEIGHT;

  return (
    <Card variant="white" className="p-5 sm:p-6 space-y-5 overflow-hidden">
      {/* Header + Live Stats Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-stone-900 flex items-center gap-2">
            <Star className="w-5 h-5 text-amber-500 fill-amber-400 shrink-0" />
            <span>{t.prescription.journey.title}</span>
          </h2>
          <p className="text-xs sm:text-sm text-stone-600 mt-0.5">
            {t.prescription.journey.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-50 border border-orange-200 text-xs font-extrabold text-orange-800">
            <Flame className="w-3.5 h-3.5 text-orange-500 fill-orange-400" />
            {currentStreak} {t.home.streakPill}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs font-extrabold text-amber-900">
            <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
            {xp.toLocaleString()} XP
          </span>
        </div>
      </div>

      {/* Current Stage Progress Bar */}
      <div className="rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50/70 to-amber-50/70 border-2 border-emerald-200/80 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs font-bold">
          <span className="text-emerald-950">
            {t.home.levelPill} {level} • {t.prescription.journey.stages[activeIndex]?.title ?? profile.level_name}
          </span>
          <span className="text-emerald-700 font-black">
            {isMaxStage
              ? t.prescription.journey.maxReached
              : t.prescription.journey.xpToNext
                  .replace('{xp}', String(xpToNext))
                  .replace('{next}', nextStageTitle)}
          </span>
        </div>
        <div className="w-full h-3 rounded-full bg-white/90 border border-emerald-200 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-700"
            style={{ width: `${Math.max(stagePercent, 8)}%` }}
          />
        </div>
      </div>

      {/* Winding Duolingo Path */}
      <div className="mx-auto w-full max-w-md pt-6">
        <div className="relative w-full" style={{ height: `${totalHeight}px` }}>
          {/* Curved SVG connectors behind the nodes */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox={`0 0 100 ${totalHeight}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {STAGE_CONFIG.slice(0, -1).map((stage, idx) => {
            const next = STAGE_CONFIG[idx + 1];
            const y1 = idx * ROW_HEIGHT + ROW_HEIGHT / 2;
            const y2 = (idx + 1) * ROW_HEIGHT + ROW_HEIGHT / 2;
            const midY = (y1 + y2) / 2;
            const d = `M ${stage.offsetPct} ${y1} C ${stage.offsetPct} ${midY}, ${next.offsetPct} ${midY}, ${next.offsetPct} ${y2}`;
            const isSegmentDone = idx < activeIndex;
            return (
              <path
                key={stage.xpRequired}
                d={d}
                fill="none"
                stroke={isSegmentDone ? '#10B981' : '#D6D3D1'}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={isSegmentDone ? undefined : '4 4'}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>

        {/* Stage Nodes */}
        {STAGE_CONFIG.map((stage, idx) => {
          const Icon = stage.icon;
          const stageCopy = t.prescription.journey.stages[idx];
          const isCompleted = idx < activeIndex;
          const isCurrent = idx === activeIndex;
          const isRightLabel = stage.offsetPct <= 50;
          const topPx = idx * ROW_HEIGHT + ROW_HEIGHT / 2;

          return (
            <div
              key={stage.xpRequired}
              className="absolute inset-x-0 -translate-y-1/2 flex items-center"
              style={{ top: `${topPx}px` }}
            >
              {/* Node Circle positioned along the S-curve */}
              <div
                className="relative -translate-x-1/2 flex items-center justify-center"
                style={{ left: `${stage.offsetPct}%` }}
              >
                {isCurrent && (
                  <>
                    <span className="absolute -inset-2 rounded-full border-4 border-emerald-400/50 animate-pulse pointer-events-none" />
                    <div className="absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap bg-emerald-700 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full shadow-sm z-20">
                      {t.prescription.journey.youAreHere}
                    </div>
                  </>
                )}

                <div
                  className={`relative z-10 w-16 h-16 rounded-full flex items-center justify-center transition-transform ${
                    isCompleted
                      ? 'bg-emerald-500 border-2 border-emerald-600 border-b-4 border-b-emerald-700 text-white shadow-md'
                      : isCurrent
                        ? `${stage.accent} border-2 border-b-4 text-white shadow-lg scale-105`
                        : 'bg-stone-100 border-2 border-stone-200 border-b-4 border-b-stone-300 text-stone-400'
                  }`}
                >
                  {isCompleted ? (
                    <Check className="w-7 h-7 stroke-[3]" />
                  ) : isCurrent ? (
                    <div className="w-11 h-11 rounded-full bg-white/95 flex items-center justify-center shadow-inner">
                      <Mascot expression={profile.avatar_mascot || 'happy'} size="sm" />
                    </div>
                  ) : (
                    <Icon className="w-6 h-6" />
                  )}

                  {!isCompleted && !isCurrent && (
                    <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white border border-stone-300 flex items-center justify-center text-stone-400">
                      <Lock className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>

                {/* Label Card anchored beside the node without colliding with the curve */}
                <div
                  className={`absolute top-1/2 -translate-y-1/2 w-40 sm:w-52 rounded-2xl border px-3 py-2 shadow-2xs ${
                    isRightLabel ? 'left-[76px]' : 'right-[76px] text-right'
                  } ${
                    isCurrent
                      ? 'bg-emerald-50 border-emerald-300'
                      : isCompleted
                        ? 'bg-white border-emerald-200'
                        : 'bg-stone-50/90 border-stone-200'
                  }`}
                >
                  <div className={`flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider ${isRightLabel ? '' : 'justify-end'}`}>
                    <span className={isCompleted || isCurrent ? 'text-emerald-700' : 'text-stone-400'}>
                      {t.prescription.journey.stepLabel.replace('{step}', String(idx + 1))}
                    </span>
                    <span className="text-stone-300">•</span>
                    <span className={isCompleted || isCurrent ? 'text-amber-600' : 'text-stone-400'}>
                      {stage.xpRequired.toLocaleString()} XP
                    </span>
                  </div>
                  <p className={`text-xs sm:text-sm font-black leading-tight mt-0.5 ${isCompleted || isCurrent ? 'text-stone-900' : 'text-stone-500'}`}>
                    {stageCopy?.title}
                  </p>
                  <p className="text-[11px] text-stone-500 leading-snug mt-0.5 line-clamp-2">
                    {stageCopy?.desc}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
        </div>
      </div>

      {/* XP Earning Tip Footer */}
      <p className="text-xs text-stone-500 text-center bg-stone-50 border border-stone-200 rounded-2xl py-2.5 px-3">
        {t.prescription.journey.howToEarn}
      </p>
    </Card>
  );
}
