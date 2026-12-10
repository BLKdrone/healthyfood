'use client';

import React, { useEffect, useId, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import { DataLayer } from '@/lib/data-layer';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import type { FoodComponent, Meal, ScanPoint } from '@/lib/mock-data';

type ScanColor = NonNullable<FoodComponent['color']>;

const OUTLINE_COLORS: Record<ScanColor, { shape: string; badge: string }> = {
  mint: { shape: 'stroke-emerald-400 fill-emerald-500/15', badge: 'bg-emerald-500 text-white' },
  peach: { shape: 'stroke-orange-400 fill-orange-500/15', badge: 'bg-orange-500 text-white' },
  butter: { shape: 'stroke-amber-300 fill-amber-400/15', badge: 'bg-amber-400 text-amber-950' },
};

const CATEGORY_COLOR: Record<FoodComponent['category'], ScanColor> = {
  veggies: 'mint',
  protein: 'peach',
  carbs: 'butter',
};

const colorOf = (c: FoodComponent): ScanColor => c.color ?? CATEGORY_COLOR[c.category] ?? 'mint';

function hasOutline(c: FoodComponent): c is FoodComponent & { polygon: ScanPoint[] } {
  return Array.isArray(c.polygon) && c.polygon.length >= 3;
}

/** True when a meal has a saved AI scan that can be shown. */
export function mealHasAiScan(meal: Meal): boolean {
  return Boolean(meal.image_url) && (meal.components ?? []).some(hasOutline);
}

/** Loads a displayable URL for a meal photo (private photos get a temporary signed link). */
export function useMealImageUrl(imageUrl: string | undefined) {
  const [state, setState] = useState<{ source?: string; url: string | null }>({ url: null });

  useEffect(() => {
    if (!imageUrl) return;
    let cancelled = false;
    DataLayer.resolveMealImageUrl(imageUrl).then((url) => {
      if (!cancelled) setState({ source: imageUrl, url });
    });
    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  const isLoading = Boolean(imageUrl) && state.source !== imageUrl;
  return { url: isLoading ? null : state.url, isLoading };
}

interface MealScanViewerProps {
  meal: Meal;
  isOpen: boolean;
  onClose: () => void;
}

export function MealScanViewer({ meal, isOpen, onClose }: MealScanViewerProps) {
  const { t } = useTranslation();
  const { url, isLoading } = useMealImageUrl(isOpen ? meal.image_url : undefined);
  const clipId = useId();
  const components = meal.components ?? [];
  const outlined = components.filter(hasOutline);
  const isConfirmed = meal.status !== 'pending_intake';

  // Clip outlines to the plate/bowl (an ellipse inside its box), like the camera screen does.
  const plate = meal.plate;
  const plateEllipse = plate
    ? { cx: plate.left + plate.width / 2, cy: plate.top + plate.height / 2, rx: plate.width / 2, ry: plate.height / 2 }
    : null;

  return (
    <ResponsiveSheet isOpen={isOpen} onClose={onClose} title={t.portionCard.aiScanTitle}>
      <p className="-mt-2 mb-3 text-xs text-stone-500">{t.portionCard.aiScanHint}</p>

      {/* Photo with the saved AI outlines drawn on top */}
      <div className="relative overflow-hidden rounded-2xl border-2 border-stone-200 bg-stone-100">
        {url ? (
          <>
            {/* Plain <img> keeps the photo's own shape, so outlines (percent of the photo) line up exactly. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={meal.title} className="block h-auto w-full" />
            <svg
              className="absolute inset-0 h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {plateEllipse && (
                <defs>
                  <clipPath id={clipId}>
                    <ellipse cx={plateEllipse.cx} cy={plateEllipse.cy} rx={plateEllipse.rx} ry={plateEllipse.ry} />
                  </clipPath>
                </defs>
              )}
              <g clipPath={plateEllipse ? `url(#${clipId})` : undefined}>
                {outlined.map((c) => (
                  <polygon
                    key={c.id}
                    points={c.polygon.map((p) => `${p.x},${p.y}`).join(' ')}
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    className={`stroke-2 ${OUTLINE_COLORS[colorOf(c)].shape}`}
                  />
                ))}
              </g>
            </svg>

            {/* Numbered markers in the middle of each outline */}
            {outlined.map((c, i) => {
              const cx = c.polygon.reduce((sum, p) => sum + p.x, 0) / c.polygon.length;
              const cy = c.polygon.reduce((sum, p) => sum + p.y, 0) / c.polygon.length;
              return (
                <span
                  key={c.id}
                  className={`absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-xs font-black shadow-md ${OUTLINE_COLORS[colorOf(c)].badge}`}
                  style={{ left: `${cx}%`, top: `${cy}%` }}
                >
                  {i + 1}
                </span>
              );
            })}
          </>
        ) : isLoading ? (
          <div className="h-56 w-full animate-pulse bg-stone-200" />
        ) : (
          <div className="flex h-40 flex-col items-center justify-center gap-2 px-4 text-center text-xs font-semibold text-stone-500">
            <ImageOff className="h-6 w-6" />
            {t.portionCard.aiScanPhotoUnavailable}
          </div>
        )}
      </div>

      {/* Food list matching the numbers on the photo */}
      <h4 className="mt-4 mb-2 text-sm font-black text-stone-900">{t.portionCard.aiScanFoods}</h4>
      <ol className="space-y-2">
        {outlined.map((c, i) => (
          <li key={c.id} className="flex items-center gap-3 rounded-xl border border-stone-200 bg-stone-50 p-2.5">
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black ${OUTLINE_COLORS[colorOf(c)].badge}`}
            >
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-stone-900">{c.name}</p>
              <p className="text-[11px] font-semibold text-stone-500">{t.portionCard.categories[c.category]}</p>
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-1 text-[10px] font-bold">
              <span className="rounded-md border border-stone-200 bg-white px-1.5 py-0.5 text-stone-700">
                {t.portionCard.aiScanDetected} {c.detectedRatio}%
              </span>
              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-emerald-800">
                {t.portionCard.aiScanRecommended} {c.recommendedIntakePercent}%
              </span>
              {isConfirmed && c.actualIntakePercent !== undefined && (
                <span className="rounded-md border border-stone-300 bg-stone-100 px-1.5 py-0.5 text-stone-900">
                  {t.portionCard.aiScanAte} {c.actualIntakePercent}%
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>
    </ResponsiveSheet>
  );
}
