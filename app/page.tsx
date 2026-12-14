'use client';

import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, Suspense } from 'react';
import Image from 'next/image';
import { CAMERA_BUSY_EVENT } from '@/components/meal/IntakePopup';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card } from '@/components/ui/Card';
import { Mascot } from '@/components/mascot/Mascot';
import { fireConfetti } from '@/components/effects/Confetti';
import { analyzeMeal, type MealAnalysisResult, type PlateArea, type PlateZone } from '@/lib/ai/meal-analyzer';
import { DataLayer } from '@/lib/data-layer';
import { formatDateKey } from '@/components/calendar/MealPlannerCalendar';
import type { Meal, FoodComponent } from '@/lib/mock-data';
import { requestNotificationPermission } from '@/lib/notifications';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { extractNutrientMap, getPresentNutrients, scaleNutrientMap, sumNutrientMaps } from '@/lib/nutrition/nutrients';
import { useTrackedNutrients } from '@/lib/nutrition/useTrackedNutrients';
import {
  Camera as CameraIcon,
  RefreshCw,
  Upload,
  Sparkles,
  CheckCircle,
  AlertTriangle,
  RotateCcw,
  Star,
  Flame,
  ArrowRight,
  Calendar as CalendarIcon,
  Edit3,
  Sliders,
  Check,
  Plus,
  HelpCircle,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
  ClipboardList,
  Lightbulb,
} from 'lucide-react';

const MEAL_TYPES: { id: Meal['meal_type']; label: string; icon: string }[] = [
  { id: 'breakfast', label: 'Breakfast', icon: '🍳' },
  { id: 'lunch', label: 'Lunch', icon: '🥗' },
  { id: 'dinner', label: 'Dinner', icon: '🍽️' },
  { id: 'snack', label: 'Snack', icon: '🍎' },
];

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function getDefaultMealType(): Meal['meal_type'] {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 16) return 'lunch';
  if (hour >= 16 && hour < 18) return 'snack';
  return 'dinner';
}

const SCANNER_ASPECT_RATIO = 9 / 16;

type Point = { x: number; y: number };

// Map a point (percent of the full image) into the cropped "object-cover" frame.
function mapPointToCoverFrame(
  point: Point,
  sourceAspectRatio: number | null,
  frameAspect: number = SCANNER_ASPECT_RATIO
): Point {
  const imageAspectRatio = sourceAspectRatio ?? frameAspect;
  const visibleWidth = Math.min(1, frameAspect / imageAspectRatio);
  const visibleHeight = Math.min(1, imageAspectRatio / frameAspect);
  const cropLeft = (1 - visibleWidth) / 2;
  const cropTop = (1 - visibleHeight) / 2;
  return {
    x: ((point.x / 100 - cropLeft) / visibleWidth) * 100,
    y: ((point.y / 100 - cropTop) / visibleHeight) * 100,
  };
}

// Used when the AI does not return a polygon: a box with its corners cut off (octagon).
function boxToPolygon(box: { top: number; left: number; width: number; height: number }): Point[] {
  const cut = Math.min(box.width, box.height) * 0.25;
  const l = box.left;
  const t = box.top;
  const r = box.left + box.width;
  const b = box.top + box.height;
  return [
    { x: l + cut, y: t },
    { x: r - cut, y: t },
    { x: r, y: t + cut },
    { x: r, y: b - cut },
    { x: r - cut, y: b },
    { x: l + cut, y: b },
    { x: l, y: b - cut },
    { x: l, y: t + cut },
  ];
}

function isValidPolygon(polygon: unknown): polygon is Point[] {
  return (
    Array.isArray(polygon) &&
    polygon.length >= 3 &&
    polygon.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
  );
}

// Bowl/plate as an ellipse in screen percentages (slightly inset so outlines stay visible at the rim).
function mapPlateToEllipse(
  plate: PlateArea | undefined,
  sourceAspectRatio: number | null,
  frameAspect: number = SCANNER_ASPECT_RATIO
): { cx: number; cy: number; rx: number; ry: number } | null {
  if (!plate) return null;
  const a = mapPointToCoverFrame({ x: plate.left, y: plate.top }, sourceAspectRatio, frameAspect);
  const b = mapPointToCoverFrame(
    { x: plate.left + plate.width, y: plate.top + plate.height },
    sourceAspectRatio,
    frameAspect
  );
  const inset = 0.94;
  return {
    cx: (a.x + b.x) / 2,
    cy: (a.y + b.y) / 2,
    rx: (Math.abs(b.x - a.x) / 2) * inset,
    ry: (Math.abs(b.y - a.y) / 2) * inset,
  };
}

const FRACTIONS: { value: number; label: string }[] = [
  { value: 1 / 4, label: '¼' },
  { value: 1 / 3, label: '⅓' },
  { value: 1 / 2, label: '½' },
  { value: 2 / 3, label: '⅔' },
  { value: 3 / 4, label: '¾' },
];

// Shared Magic Plate recommended intake percentage (capped at 100% of what is on the plate).
function getRecommendedIntakePercent(zone: PlateZone): number {
  if (zone.actualRatio > zone.targetRatio && zone.actualRatio > 0 && zone.targetRatio > 0) {
    return Math.min(100, Math.max(25, Math.round((zone.targetRatio / zone.actualRatio) * 100)));
  }
  return 100;
}

// Rough nutrition differences between foods, used when the user corrects what the AI saw.
// Checked in this order, so "tofu with minced pork" counts as tofu.
const FOOD_GROUPS: { match: RegExp; calories: number; sodium: number; carbs: number; protein: number }[] = [
  { match: /chicken|turkey|ไก่/, calories: 0.88, sodium: 0.82, carbs: 1, protein: 1.15 },
  { match: /fish|salmon|ปลา|แซลมอน/, calories: 0.82, sodium: 0.75, carbs: 1, protein: 1.08 },
  { match: /tofu|\bplant|เต้าหู้/, calories: 0.65, sodium: 0.55, carbs: 1, protein: 0.85 },
  { match: /pork|tonkatsu|beef|หมู|ทงคัตสึ|เนื้อ/, calories: 1.18, sodium: 1.25, carbs: 1, protein: 1 },
  { match: /\bbrown\b|quinoa|ข้าวกล้อง|ไรซ์เบอร์รี่|ควินัว/, calories: 0.94, sodium: 1, carbs: 0.88, protein: 1 },
];

function findFoodGroup(name: string) {
  // Fish sauce and fermented fish are seasonings, not a fish dish
  const food = name.toLowerCase().replace(/fish sauce|น้ำปลา|ปลาร้า/g, ' ');
  return FOOD_GROUPS.find((group) => group.match.test(food));
}

/**
 * Nutrition of a food after the user corrects its name or portion. `original` must be the zone as
 * the AI returned it. A nutrient the AI estimated as 0 stays 0.
 */
function estimateZoneNutrition(original: PlateZone, foodName: string, ratio: number) {
  const group = findFoodGroup(foodName);
  // Same kind of food as the AI saw (or an unknown one): keep the AI's own numbers
  const change = group && group !== findFoodGroup(original.name) ? group : null;
  // 30 is the share the analyzer assumes when the AI gives none
  const portion = ratio === original.actualRatio ? 1 : ratio / (original.actualRatio || 30);
  const scaled = (factor: number) => scaleNutrientMap(original, factor * portion);

  const nutrients = scaled(change?.calories ?? 1);
  nutrients.sodium_mg = scaled(change?.sodium ?? 1).sodium_mg;
  nutrients.carbs_g = scaled(change?.carbs ?? 1).carbs_g;
  nutrients.protein_g = scaled(change?.protein ?? 1).protein_g;
  return {
    calories: nutrients.calories,
    sodium_mg: nutrients.sodium_mg,
    carbs_g: nutrients.carbs_g,
    protein_g: nutrients.protein_g,
    nutrients,
  };
}

// Formats floating bubble guidance with the food's exact card name (and no nutrient text).
function portionAdvice(zone: PlateZone, language: 'en' | 'th' = 'en'): string {
  const isTh = language === 'th';
  const foodName = zone.userConfirmedName || zone.name;
  const { targetRatio, actualRatio } = zone;

  if (!Number.isFinite(targetRatio) || !Number.isFinite(actualRatio) || actualRatio <= 0 || targetRatio <= 0) {
    return zone.bubbleMessage || foodName;
  }

  const ratio = targetRatio / actualRatio; // <1 = too much on the plate, >1 = too little
  if (ratio >= 0.88 && ratio <= 1.12) {
    return isTh ? `พอดีเป๊ะ ✓ ${foodName}` : `Perfect ✓ ${foodName}`;
  }

  if (ratio < 1) {
    const nearest = FRACTIONS.reduce((best, f) =>
      Math.abs(f.value - ratio) < Math.abs(best.value - ratio) ? f : best
    );
    return isTh ? `ทาน ${nearest.label} ของ${foodName}` : `Eat ${nearest.label} of ${foodName}`;
  }

  const extra = ratio - 1; // how much more, as a share of what is already there
  if (extra >= 0.9) {
    return isTh ? `เพิ่ม${foodName} 2 เท่า` : `Double ${foodName}`;
  }
  const quarters = Math.min(3, Math.max(1, Math.round(extra * 4)));
  const frac = ['', '¼', '½', '¾'][quarters];
  return isTh ? `เพิ่ม${foodName}อีก ${frac}` : `Add ${frac} more ${foodName}`;
}
// Read-only geometric helpers used strictly to keep floating bubbles as close to their own polygon as possible.
function isPointInPolygon(px: number, py: number, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x, yi = polygon[i].y;
    const xj = polygon[j].x, yj = polygon[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointToSegmentDistance(px: number, py: number, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - a.x, py - a.y);
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / lenSq));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

function distanceToPolygon(px: number, py: number, polygon: Point[]): number {
  if (polygon.length === 0) return 0;
  if (polygon.length >= 3 && isPointInPolygon(px, py, polygon)) return 0;
  let minDist = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const d = pointToSegmentDistance(px, py, polygon[j], polygon[i]);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

function polygonAreaApprox(polygon: Point[]): number {
  let area = 0;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    area += (polygon[j].x + polygon[i].x) * (polygon[j].y - polygon[i].y);
  }
  return Math.abs(area / 2);
}

// Returns the polygon in screen percentages plus its bubble anchor, or null if it is off-screen.
function mapZoneToCoverFrame(
  zone: PlateZone,
  sourceAspectRatio: number | null,
  frameAspect: number = SCANNER_ASPECT_RATIO
): { points: Point[]; anchorX: number; anchorY: number } | null {
  const source = isValidPolygon(zone.polygon) ? zone.polygon : boxToPolygon(zone.boxCoords);
  const mapped = source.map((p) => mapPointToCoverFrame(p, sourceAspectRatio, frameAspect));

  const xs = mapped.map((p) => p.x);
  const ys = mapped.map((p) => p.y);
  if (Math.max(...xs) <= 0 || Math.min(...xs) >= 100 || Math.max(...ys) <= 0 || Math.min(...ys) >= 100) {
    return null;
  }

  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const points = mapped.map((p) => ({ x: clamp(p.x), y: clamp(p.y) }));
  const clampedXs = points.map((p) => p.x);
  const clampedYs = points.map((p) => p.y);

  return {
    points,
    anchorX: (Math.min(...clampedXs) + Math.max(...clampedXs)) / 2,
    anchorY: Math.min(...clampedYs),
  };
}

function CameraContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const dateParam = searchParams.get('date');
  const { t, language } = useTranslation();
  const trackedNutrients = useTrackedNutrients();

  const targetDate = useMemo(() => {
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      const [y, m, d] = dateParam.split('-').map(Number);
      const dObj = new Date(y, m - 1, d);
      if (!isNaN(dObj.getTime())) return dObj;
    }
    return new Date();
  }, [dateParam]);

  const isToday = formatDateKey(targetDate) === formatDateKey(new Date());
  const dateBadgeLabel = isToday
    ? t.common.today
    : `${MONTH_NAMES[targetDate.getMonth()]} ${targetDate.getDate()}`;

  const [mealType, setMealType] = useState<Meal['meal_type']>(getDefaultMealType);
  const videoRef = useRef<HTMLVideoElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const topToolbarRef = useRef<HTMLDivElement>(null);
  const bottomOverlayRef = useRef<HTMLDivElement>(null);
  const bubbleRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [frameAspect, setFrameAspect] = useState<number>(SCANNER_ASPECT_RATIO);
  const [resolvedBubbles, setResolvedBubbles] = useState<Record<string, { x: number; y: number }>>({});
  const [stream, setStream] = useState<MediaStream | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [isCaptured, setIsCaptured] = useState<boolean>(false); // true when selectedImage is a photo taken with the camera
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);

  // The photo to scan (taken or uploaded); null until the user adds one
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisResult, setAnalysisResult] = useState<MealAnalysisResult | null>(null);
  const [verifiedZones, setVerifiedZones] = useState<PlateZone[]>([]);
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [customFoodInputs, setCustomFoodInputs] = useState<Record<string, string>>({});
  const [isOtherActive, setIsOtherActive] = useState<Record<string, boolean>>({});
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [analysisImageAspectRatio, setAnalysisImageAspectRatio] = useState<number | null>(null);
  const [isLogged, setIsLogged] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  // The photo already uploaded for this meal, so trying again doesn't store it twice
  const uploadedPhotoRef = useRef<{ source: string; url: string } | null>(null);

  const overlayData = useMemo(() => {
    if (!analysisResult) {
      return {
        plateEllipse: null as ReturnType<typeof mapPlateToEllipse>,
        shapes: [] as Array<{ zone: PlateZone; shape: NonNullable<ReturnType<typeof mapZoneToCoverFrame>> }>,
        initialBubbles: {} as Record<string, { x: number; y: number }>,
      };
    }

    const plateEllipse = mapPlateToEllipse(analysisResult.plate, analysisImageAspectRatio, frameAspect);
    const activeZones = verifiedZones.length > 0 ? verifiedZones : analysisResult.zones;
    const shapes = activeZones.flatMap((zone) => {
      const shape = mapZoneToCoverFrame(zone, analysisImageAspectRatio, frameAspect);
      return shape ? [{ zone, shape }] : [];
    });

    // Initial fallback coordinates close to each polygon before DOM measurement runs.
    const minTop = 28;
    const maxBottom = 74;
    const estH = 11;
    const estW = 48;
    const items = shapes.map(({ zone, shape }) => {
      const xs = shape.points.map((p) => p.x);
      const ys = shape.points.map((p) => p.y);
      const centerX = xs.reduce((s, v) => s + v, 0) / Math.max(1, xs.length);
      const centerY = ys.reduce((s, v) => s + v, 0) / Math.max(1, ys.length);
      let x = Math.min(72, Math.max(28, centerX));
      let y = Math.max(shape.anchorY, minTop);
      if (y > maxBottom) y = Math.min(maxBottom, Math.max(minTop, centerY + estH / 2));
      return { id: zone.id, x, y, points: shape.points };
    });

    const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
    const placed: Array<{ x: number; y: number }> = [];
    const initialBubbles: Record<string, { x: number; y: number }> = {};

    for (const item of sorted) {
      let bestX = item.x;
      let bestY = Math.min(maxBottom, Math.max(minTop, item.y));
      let bestScore = Infinity;
      for (let cy = minTop; cy <= maxBottom; cy += 4) {
        for (let cx = 26; cx <= 74; cx += 8) {
          if (placed.some((p) => Math.abs(p.x - cx) < estW && Math.abs(p.y - cy) < estH)) continue;
          const dist = distanceToPolygon(cx, cy - estH / 2, item.points) + 0.1 * Math.hypot(cx - item.x, cy - item.y);
          if (dist < bestScore) {
            bestScore = dist;
            bestX = cx;
            bestY = cy;
          }
        }
      }
      placed.push({ x: bestX, y: bestY });
      initialBubbles[item.id] = { x: bestX, y: bestY };
    }

    return { plateEllipse, shapes, initialBubbles };
  }, [analysisResult, verifiedZones, analysisImageAspectRatio, frameAspect]);

  // Measure real bubble DOM bounding boxes and pick the collision-free placement closest to each polygon.
  useLayoutEffect(() => {
    const screenEl = screenRef.current;
    if (!analysisResult || overlayData.shapes.length === 0 || !screenEl) {
      setResolvedBubbles((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }

    const frameW = screenEl.clientWidth;
    const frameH = screenEl.clientHeight;
    if (frameW <= 0 || frameH <= 0) return;

    const topBarH = topToolbarRef.current?.offsetHeight ?? 110;
    const bottomBarH = bottomOverlayRef.current?.offsetHeight ?? 160;
    const minTopPct = Math.min(38, (topBarH / frameH) * 100 + 1.5);
    const maxBottomPct = Math.max(minTopPct + 20, 100 - (bottomBarH / frameH) * 100 - 1.5);
    const gapXPct = (6 / frameW) * 100;
    const gapYPct = (6 / frameH) * 100;

    const clamp = (val: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, val));

    interface BoxInput {
      id: string;
      points: Point[];
      area: number;
      idealX: number;
      idealY: number;
      centerX: number;
      centerY: number;
      wPct: number;
      hPct: number;
      minX: number;
      maxX: number;
      minY: number;
      maxY: number;
    }

    const inputs: BoxInput[] = overlayData.shapes.map(({ zone, shape }) => {
      const el = bubbleRefs.current[zone.id];
      const wPx = el?.offsetWidth || frameW * 0.48;
      const hPx = el?.offsetHeight || 52;
      const wPct = Math.min(72, (wPx / frameW) * 100);
      const hPct = Math.min(28, (hPx / frameH) * 100);

      const minX = wPct / 2 + 2;
      const maxX = Math.max(minX, 100 - wPct / 2 - 2);
      const minY = Math.min(maxBottomPct, minTopPct + hPct);
      const maxY = maxBottomPct;

      const xs = shape.points.map((p) => p.x);
      const ys = shape.points.map((p) => p.y);
      const centerX = xs.reduce((s, v) => s + v, 0) / Math.max(1, xs.length);
      const centerY = ys.reduce((s, v) => s + v, 0) / Math.max(1, ys.length);

      let idealX = centerX;
      let idealY = shape.anchorY;
      if (overlayData.plateEllipse) {
        const pe = overlayData.plateEllipse;
        idealX = clamp(idealX, pe.cx - pe.rx * 0.72, pe.cx + pe.rx * 0.72);
        idealY = clamp(idealY, pe.cy - pe.ry * 0.75, pe.cy + pe.ry * 0.75);
      }
      idealX = clamp(idealX, minX, maxX);
      idealY = clamp(idealY, minY, maxY);

      return {
        id: zone.id,
        points: shape.points,
        area: polygonAreaApprox(shape.points),
        idealX,
        idealY,
        centerX: clamp(centerX, minX, maxX),
        centerY: clamp(centerY + hPct / 2, minY, maxY),
        wPct,
        hPct,
        minX,
        maxX,
        minY,
        maxY,
      };
    });

    const solveForOrder = (order: BoxInput[]) => {
      const placed: Array<{ left: number; right: number; top: number; bottom: number }> = [];
      const positions: Record<string, { x: number; y: number }> = {};
      let totalCost = 0;

      const rectsOverlap = (ax: number, ay: number, w: number, h: number, gx: number, gy: number) => {
        const aLeft = ax - w / 2 - gx;
        const aRight = ax + w / 2 + gx;
        const aTop = ay - h - gy;
        const aBottom = ay + gy;
        return placed.some(
          (b) => !(aRight <= b.left || aLeft >= b.right || aBottom <= b.top || aTop >= b.bottom)
        );
      };

      for (const box of order) {
        const polyMinY = Math.min(...box.points.map((p) => p.y));
        const polyMaxY = Math.max(...box.points.map((p) => p.y));

        const xSet = new Set<number>([
          box.idealX,
          box.centerX,
          box.minX,
          box.maxX,
          clamp(box.idealX - 10, box.minX, box.maxX),
          clamp(box.idealX + 10, box.minX, box.maxX),
        ]);
        for (const p of placed) {
          xSet.add(clamp(p.right + box.wPct / 2 + gapXPct, box.minX, box.maxX));
          xSet.add(clamp(p.left - box.wPct / 2 - gapXPct, box.minX, box.maxX));
        }
        for (let gx = box.minX; gx <= box.maxX; gx += 6) {
          xSet.add(Math.round(gx * 10) / 10);
        }

        const ySet = new Set<number>([
          box.idealY,
          box.centerY,
          clamp(polyMinY, box.minY, box.maxY),
          clamp(polyMinY + box.hPct, box.minY, box.maxY),
          clamp(polyMaxY + box.hPct, box.minY, box.maxY),
          box.minY,
          box.maxY,
        ]);
        for (const p of placed) {
          const below = p.bottom + box.hPct + gapYPct;
          if (below <= box.maxY) ySet.add(below);
          const above = p.top - gapYPct;
          if (above >= box.minY) ySet.add(above);
        }
        for (let gy = box.minY; gy <= box.maxY; gy += 3) {
          ySet.add(Math.round(gy * 10) / 10);
        }

        const xCandidates = Array.from(xSet);
        const yCandidates = Array.from(ySet);

        let chosen: { x: number; y: number } | null = null;
        let bestCost = Infinity;

        for (const [gx, gy] of [
          [gapXPct, gapYPct],
          [gapXPct * 0.4, gapYPct * 0.4],
          [0.15, 0.15],
        ]) {
          for (const cy of yCandidates) {
            for (const cx of xCandidates) {
              if (rectsOverlap(cx, cy, box.wPct, box.hPct, gx, gy)) continue;
              const bubbleCenterY = cy - box.hPct / 2;
              const polyDist = distanceToPolygon(cx, bubbleCenterY, box.points);
              const anchorBias = 0.15 * Math.hypot(cx - box.idealX, cy - box.idealY);
              const score = polyDist + anchorBias;
              if (score < bestCost) {
                bestCost = score;
                chosen = { x: cx, y: cy };
              }
            }
          }
          if (chosen) break;
        }

        // Fallback if packed: pick spot with minimal overlap area + proximity penalty
        if (!chosen) {
          let fallbackScore = Infinity;
          let bestX = box.idealX;
          let bestY = box.idealY;
          for (const cy of yCandidates) {
            for (const cx of [box.idealX, box.centerX, box.minX, box.maxX]) {
              const aLeft = cx - box.wPct / 2;
              const aRight = cx + box.wPct / 2;
              const aTop = cy - box.hPct;
              const aBottom = cy;
              let overlapArea = 0;
              for (const b of placed) {
                const ox = Math.max(0, Math.min(aRight, b.right) - Math.max(aLeft, b.left));
                const oy = Math.max(0, Math.min(aBottom, b.bottom) - Math.max(aTop, b.top));
                overlapArea += ox * oy;
              }
              const polyDist = distanceToPolygon(cx, cy - box.hPct / 2, box.points);
              const score = overlapArea * 50 + polyDist;
              if (score < fallbackScore) {
                fallbackScore = score;
                bestX = cx;
                bestY = cy;
              }
            }
          }
          chosen = { x: bestX, y: bestY };
          bestCost = fallbackScore;
        }

        totalCost += bestCost;
        placed.push({
          left: chosen.x - box.wPct / 2,
          right: chosen.x + box.wPct / 2,
          top: chosen.y - box.hPct,
          bottom: chosen.y,
        });
        positions[box.id] = chosen;
      }

      return { positions, totalCost };
    };

    const candidateOrders: BoxInput[][] = [
      [...inputs].sort((a, b) => a.area - b.area),
      [...inputs].sort((a, b) => a.idealY - b.idealY || a.idealX - b.idealX),
      [...inputs].sort((a, b) => b.idealY - a.idealY || a.idealX - b.idealX),
      [...inputs].sort((a, b) => a.idealX - b.idealX || a.idealY - b.idealY),
    ];

    let bestSolution = solveForOrder(candidateOrders[0]);
    for (let i = 1; i < candidateOrders.length; i++) {
      const attempt = solveForOrder(candidateOrders[i]);
      if (attempt.totalCost < bestSolution.totalCost) {
        bestSolution = attempt;
      }
    }
    const nextPositions = bestSolution.positions;

    setResolvedBubbles((prev) => {
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(nextPositions);
      if (
        prevKeys.length === nextKeys.length &&
        nextKeys.every(
          (k) =>
            prev[k] &&
            Math.abs(prev[k].x - nextPositions[k].x) < 0.15 &&
            Math.abs(prev[k].y - nextPositions[k].y) < 0.15
        )
      ) {
        return prev;
      }
      return nextPositions;
    });
  }, [analysisResult, overlayData, language, frameAspect]);

  // Dynamic recalculation of totals based on user's verified foods and portions
  const calculatedTotals = useMemo(() => {
    if (!verifiedZones || verifiedZones.length === 0) {
      const fallbackNutrients = extractNutrientMap(analysisResult);
      const fallbackRecommended = analysisResult?.zones?.length
        ? sumNutrientMaps(
            analysisResult.zones.map((z) => ({
              nutrients: scaleNutrientMap(z, getRecommendedIntakePercent(z) / 100),
            }))
          )
        : fallbackNutrients;
      return {
        calories: fallbackNutrients.calories ?? analysisResult?.calories ?? 0,
        sodium_mg: fallbackNutrients.sodium_mg ?? analysisResult?.sodium_mg ?? 0,
        carbs_g: fallbackNutrients.carbs_g ?? analysisResult?.carbs_g ?? 0,
        protein_g: fallbackNutrients.protein_g ?? analysisResult?.protein_g ?? 0,
        nutrients: fallbackNutrients,
        recommendedNutrients: fallbackRecommended,
        portionScore: analysisResult?.portionScore || 8.5,
      };
    }
    const nutrients = sumNutrientMaps(verifiedZones);
    const recommendedNutrients = sumNutrientMaps(
      verifiedZones.map((z) => ({
        nutrients: scaleNutrientMap(z, getRecommendedIntakePercent(z) / 100),
      }))
    );
    const calories = nutrients.calories ?? 0;
    const sodium_mg = nutrients.sodium_mg ?? 0;
    const carbs_g = nutrients.carbs_g ?? 0;
    const protein_g = nutrients.protein_g ?? 0;

    // Dynamic Portion Score based on vegetable ratio vs target
    const totalRatio = verifiedZones.reduce((sum, z) => sum + z.actualRatio, 0) || 100;
    const veggieRatio =
      (verifiedZones.filter((z) => z.category === 'veggies').reduce((sum, z) => sum + z.actualRatio, 0) /
        totalRatio) *
      100;
    let portionScore = 7.0;
    if (veggieRatio >= 45 && veggieRatio <= 55) portionScore = 9.8;
    else if (veggieRatio >= 40) portionScore = 9.3;
    else if (veggieRatio >= 30) portionScore = 8.6;
    else if (veggieRatio >= 20) portionScore = 7.9;
    else portionScore = 6.8;

    return {
      calories: Math.max(calories, 1),
      sodium_mg: Math.max(sodium_mg, 1),
      carbs_g: Math.max(carbs_g, 0),
      protein_g: Math.max(protein_g, 0),
      nutrients,
      recommendedNutrients,
      portionScore: Math.round(portionScore * 10) / 10,
    };
  }, [verifiedZones, analysisResult]);

  // Both handlers start again from the AI's original zone (same position in the list), never from
  // numbers that were already adjusted, so repeated or undone changes can't add up.
  const handleSelectAlternative = (zoneId: string, newFoodName: string) => {
    const originals = analysisResult?.zones ?? [];
    setVerifiedZones((prev) =>
      prev.map((z, i) =>
        z.id === zoneId
          ? {
              ...z,
              ...estimateZoneNutrition(originals[i] ?? z, newFoodName, z.actualRatio),
              name: newFoodName,
              userConfirmedName: newFoodName,
              isUserEdited: true,
              confidence: 'high', // Confirmed by user
            }
          : z
      )
    );
    setIsOtherActive((prev) => ({ ...prev, [zoneId]: false }));
  };

  // Handler for portion editing (no confirmation required by default)
  const handlePortionChange = (zoneId: string, newRatio: number) => {
    const originals = analysisResult?.zones ?? [];
    setVerifiedZones((prev) =>
      prev.map((z, i) =>
        z.id === zoneId
          ? {
              ...z,
              ...estimateZoneNutrition(originals[i] ?? z, z.name, newRatio),
              actualRatio: newRatio,
              isUserEdited: true,
              estimatedGrams: Math.round(newRatio * 3.5),
            }
          : z
      )
    );
  };

  // Keep the zone/bubble overlay in sync with the real shape of the camera screen.
  useEffect(() => {
    const el = screenRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) setFrameAspect(el.clientWidth / el.clientHeight);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Connect stream to video element whenever stream and isCameraActive change
  useEffect(() => {
    const video = videoRef.current;
    if (isCameraActive && video && stream) {
      if (video.srcObject !== stream) {
        video.srcObject = stream;
      }
      video.play().catch((err) => {
        console.warn('Video auto-play was prevented:', err);
      });
    }
  }, [stream, isCameraActive]);

  // Initialize camera
  const startCamera = useCallback(async () => {
    setCameraError(null);
    setAnalysisError(null);
    try {
      if (typeof window !== 'undefined' && (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)) {
        if (!window.isSecureContext) {
          throw new Error(
            'Camera access requires a secure connection (HTTPS or http://localhost). Browsers block camera access over plain HTTP on local network IPs.'
          );
        }
        throw new Error('Camera API is not supported or is blocked in this browser.');
      }

      let mediaStream: MediaStream;
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch {
        // Fallback for laptops/webcams where facingMode constraint causes rejection
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = mediaStream;
      setStream(mediaStream);
      setIsCameraActive(true);
      setIsCaptured(false);
      setSelectedImage(null);
    } catch (err: unknown) {
      console.error('Camera initialization error:', err);
      let errorMsg = language === 'th' ? 'ไม่สามารถเข้าถึงกล้องได้ กรุณาอนุญาตการเข้าถึงกล้อง หรือใช้วิธีอัปโหลดภาพด้านล่าง' : 'Could not access camera. Please allow camera permissions or use the upload fallback below.';
      if (err instanceof DOMException) {
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          errorMsg = language === 'th' ? 'การเข้าถึงกล้องถูกปฏิเสธ กรุณาอนุญาตสิทธิ์การเข้าถึงกล้องในการตั้งค่าเบราว์เซอร์ของคุณ' : 'Camera permission was denied. Please allow camera access in your browser address bar settings.';
        } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          errorMsg = language === 'th' ? 'ไม่พบอุปกรณ์กล้องบนอุปกรณ์นี้' : 'No camera device found on this system.';
        } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
          errorMsg = language === 'th' ? 'กล้องกำลังถูกใช้งานโดยแอปพลิเคชันหรือแท็บอื่น' : 'Camera is already in use by another application or tab.';
        } else if (err.message) {
          errorMsg = err.message;
        }
      } else if (err instanceof Error) {
        errorMsg = err.message;
      }
      setCameraError(errorMsg);
      setIsCameraActive(false);
    }
  }, [language]);

  // Stable function (no dependency on `stream`) so the unmount cleanup below never fires by accident.
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setStream(null);
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
  }, []);

  // Keeps the "How much did you eat?" popup away while someone is taking, checking or saving a photo
  const isBusy = isCameraActive || selectedImage !== null || isAnalyzing || isSaving;
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(CAMERA_BUSY_EVENT, { detail: isBusy }));
    return () => {
      window.dispatchEvent(new CustomEvent(CAMERA_BUSY_EVENT, { detail: false }));
    };
  }, [isBusy]);

  // Cleanup stream on unmount only
  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  // Freeze the current camera frame into a saved photo, then stop the camera so the user can move freely.
  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError(language === 'th' ? 'กล้องกำลังเริ่มต้นทำงาน กรุณารอสักครู่เพื่อให้ภาพปรากฏ แล้วกดถ่ายภาพอีกครั้ง' : 'Camera is still starting. Wait a second for the picture to appear, then tap Capture.');
      return;
    }
    const MAX_SIZE = 1280;
    const ratio = Math.min(1, MAX_SIZE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * ratio);
    canvas.height = Math.round(video.videoHeight * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCameraError(language === 'th' ? 'ไม่สามารถถ่ายภาพได้ กรุณาลองใหม่อีกครั้ง หรือใช้วิธีอัปโหลดไฟล์' : 'Could not capture the photo. Please try again or use Upload File.');
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);

    setCameraError(null);
    setAnalysisResult(null);
    setAnalysisError(null);
    setIsLogged(false);
    setSelectedImage(dataUrl);
    setIsCaptured(true);
    stopCamera();
  };

  const retakePhoto = () => {
    setIsCaptured(false);
    setSelectedImage(null);
    setAnalysisResult(null);
    setAnalysisError(null);
    startCamera();
  };

  // Handle Scan action
  const handleAnalyze = async () => {
    setIsAnalyzing(true);
    setAnalysisResult(null);
    setAnalysisError(null);
    setNeedsLogin(false);
    setSaveFailed(false);
    setAnalysisImageAspectRatio(null);
    // The server only allows signed-in users to scan. Check here first, because in
    // production Next.js hides server error messages, so the user would only see a generic failure.
    if (!(await DataLayer.canScanMeals())) {
      setNeedsLogin(true);
      setAnalysisError(
        language === 'th'
          ? 'กรุณาเข้าสู่ระบบเพื่อสแกนอาหาร'
          : 'Please log in to scan meals.'
      );
      setIsAnalyzing(false);
      return;
    }
    try {
      let imagePayload = selectedImage;

      // Helper to scale down images for the API
      const scaleDownImage = (source: CanvasImageSource, width: number, height: number) => {
        if (width > 0 && height > 0) setAnalysisImageAspectRatio(width / height);
        const MAX_SIZE = 1024;
        let newWidth = width;
        let newHeight = height;

        if (width > height && width > MAX_SIZE) {
          newHeight = Math.round((height * MAX_SIZE) / width);
          newWidth = MAX_SIZE;
        } else if (height > MAX_SIZE) {
          newWidth = Math.round((width * MAX_SIZE) / height);
          newHeight = MAX_SIZE;
        }

        const canvas = document.createElement('canvas');
        canvas.width = newWidth;
        canvas.height = newHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(source, 0, 0, newWidth, newHeight);
          return canvas.toDataURL('image/jpeg', 0.8);
        }
        return null;
      };

      if (isCameraActive && videoRef.current) {
        const video = videoRef.current;
        if (video.videoWidth === 0 || video.videoHeight === 0) {
          throw new Error('Camera is still initializing. Please wait a second for the feed to start and try again.');
        }
        const scaled = scaleDownImage(video, video.videoWidth, video.videoHeight);
        if (scaled) imagePayload = scaled;
      } else if (selectedImage && (selectedImage.startsWith('blob:') || selectedImage.startsWith('data:'))) {
        // Convert blob URL to Image, then scale down
        imagePayload = await new Promise((resolve, reject) => {
          const img = new window.Image();
          img.onload = () => {
            const scaled = scaleDownImage(img, img.width, img.height);
            resolve(scaled as string);
          };
          img.onerror = reject;
          img.src = selectedImage;
        });
      } else if (selectedImage && selectedImage.startsWith('http')) {
        // Unsplash images can be huge too! Let's scale them down by loading them into an Image
        imagePayload = await new Promise((resolve, reject) => {
          const img = new window.Image();
          img.crossOrigin = 'anonymous'; // required for Unsplash to allow canvas read
          img.onload = () => {
            const scaled = scaleDownImage(img, img.width, img.height);
            resolve(scaled as string);
          };
          img.onerror = reject;
          img.src = selectedImage;
        });
      }

      if (!imagePayload) throw new Error("No image available to analyze");

      const result = await analyzeMeal(imagePayload, language);

      setAnalysisResult(result);
      setVerifiedZones(result.zones.map((z) => ({ ...z })));
    } catch (error) {
      console.error("Analysis error:", error);
      const rawMsg = error instanceof Error ? error.message : '';
      let friendlyMsg =
        language === 'th'
          ? 'การวิเคราะห์มื้ออาหารล้มเหลว กรุณาลองใหม่อีกครั้ง'
          : 'Meal analysis failed. Please try again.';
      if (/GEMINI_API_KEY/i.test(rawMsg)) {
        friendlyMsg =
          language === 'th'
            ? 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY กรุณาตรวจสอบไฟล์ .env.local แล้วลองใหม่'
            : 'GEMINI_API_KEY is missing. Please configure .env.local and try again.';
      } else if (/429|quota|rate/i.test(rawMsg)) {
        friendlyMsg =
          language === 'th'
            ? 'ระบบ AI มีผู้ใช้งานจำนวนมากชั่วคราว กรุณารอสักครู่แล้วกด "ลองอีกครั้ง"'
            : 'AI service is temporarily busy (rate limit). Please wait a moment and tap Try Again.';
      } else if (/503|unavailable|overload/i.test(rawMsg)) {
        friendlyMsg =
          language === 'th'
            ? 'เซิร์ฟเวอร์ AI ไม่ตอบสนองชั่วคราว กรุณากด "ลองอีกครั้ง"'
            : 'AI service is temporarily unavailable. Please tap Try Again.';
      } else if (/no plate zones/i.test(rawMsg)) {
        friendlyMsg =
          language === 'th'
            ? 'ไม่พบอาหารในภาพ กรุณาถ่ายหรือเลือกรูปจานอาหารให้ชัดเจนขึ้นแล้วลองใหม่'
            : 'No food items could be detected clearly in this photo. Please frame the plate and try again.';
      } else if (rawMsg) {
        friendlyMsg = rawMsg;
      }
      setAnalysisError(friendlyMsg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Handle file upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      stopCamera();
      setIsCaptured(false);
      const objectUrl = URL.createObjectURL(file);
      setSelectedImage(objectUrl);
      setAnalysisResult(null);
      setVerifiedZones([]);
      setAnalysisError(null);
    }
  };

  // Handle logging meal
  const handleLogMeal = async () => {
    if (!analysisResult || isSaving || isLogged) return;

    setIsSaving(true); // Disable button immediately while uploading
    setSaveFailed(false);

    let finalImageUrl = selectedImage || '';

    // If it's a local object URL or data URL, upload it to Supabase first
    if (uploadedPhotoRef.current?.source === finalImageUrl) {
      finalImageUrl = uploadedPhotoRef.current.url;
    } else if (finalImageUrl.startsWith('blob:') || finalImageUrl.startsWith('data:')) {
      try {
        const response = await fetch(finalImageUrl);
        const blob = await response.blob();
        const ext = blob.type.split('/')[1] || 'jpg';

        const uploadedUrl = await DataLayer.uploadMealImage(blob, ext);
        if (uploadedUrl) {
          uploadedPhotoRef.current = { source: finalImageUrl, url: uploadedUrl };
          finalImageUrl = uploadedUrl;
        }
      } catch (err) {
        console.error("Failed to upload image to Supabase", err);
      }
    }

    const now = new Date();
    const logDate = new Date(targetDate);
    logDate.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());
    const targetDateTimestamp = logDate.toISOString();
    const timeLabel = logDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // Map verified zones to FoodComponents with Magic Plate recommended intake %
    const components: FoodComponent[] = (verifiedZones.length > 0 ? verifiedZones : analysisResult.zones).map((z) => {
      const recPercent = getRecommendedIntakePercent(z);

      return {
        id: z.id,
        name: z.userConfirmedName || z.name,
        category: z.category,
        confidence: z.confidence || 'high',
        alternatives: z.alternatives,
        isUserEdited: Boolean(z.isUserEdited),
        userConfirmedName: z.userConfirmedName,
        detectedRatio: z.actualRatio,
        recommendedIntakePercent: recPercent,
        actualIntakePercent: undefined, // Pending until recorded on Home screen!
        calories: z.calories ?? Math.round((z.actualRatio / 100) * calculatedTotals.calories),
        sodium_mg: z.sodium_mg ?? Math.round((z.actualRatio / 100) * calculatedTotals.sodium_mg),
        carbs_g: z.carbs_g ?? Math.round((z.actualRatio / 100) * calculatedTotals.carbs_g),
        protein_g: z.protein_g ?? Math.round((z.actualRatio / 100) * calculatedTotals.protein_g),
        nutrients: extractNutrientMap(z),
        // Keep the AI outline so the scan can be viewed again later ("View AI scan").
        polygon: isValidPolygon(z.polygon) ? z.polygon : boxToPolygon(z.boxCoords),
        color: z.color,
      };
    });

    const saved = await DataLayer
      .logMeal({
        title: analysisResult.dishName,
        meal_type: mealType,
        image_url: finalImageUrl,
        portion_score: calculatedTotals.portionScore,
        calories: calculatedTotals.calories,
        sodium_mg: calculatedTotals.sodium_mg,
        carbs_g: calculatedTotals.carbs_g,
        protein_g: calculatedTotals.protein_g,
        friendly_note: analysisResult.friendlyFeedback,
        logged_at: targetDateTimestamp,
        time_label: timeLabel,
        status: 'pending_intake',
        reminder_scheduled_at: targetDateTimestamp,
        components,
        estimated_calories: calculatedTotals.calories,
        estimated_sodium_mg: calculatedTotals.sodium_mg,
        estimated_carbs_g: calculatedTotals.carbs_g,
        estimated_protein_g: calculatedTotals.protein_g,
        nutrients: calculatedTotals.nutrients,
        estimated_nutrients: calculatedTotals.nutrients,
        plate: analysisResult.plate,
      })
      .catch(() => null);
    setIsSaving(false);
    if (!saved) {
      // Keep the scan on screen so the user can try again
      setSaveFailed(true);
      return;
    }
    setIsLogged(true);

    // Request notification permission for the 30-min reminder
    requestNotificationPermission().catch(() => {});

    fireConfetti();
    setTimeout(() => {
      router.push(`/home?date=${formatDateKey(targetDate)}&celebrate=true`);
    }, 1200);
  };

  // Round upload button that sits next to the shutter (like the gallery button in a camera app).
  const uploadButton = (
    <label className="flex flex-col items-center gap-1 cursor-pointer select-none">
      <span className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-white/60 bg-white/15 text-white backdrop-blur-md active:scale-90 transition-transform">
        <Upload className="w-5 h-5" />
      </span>
      <span className="text-xs font-bold text-white">{language === 'th' ? 'อัปโหลด' : 'Upload'}</span>
      <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
    </label>
  );

  return (
    // Phone: fills the screen between the top and the bottom navbar. sm and up: normal page with a phone frame.
    <div className="fixed inset-x-0 top-0 bottom-[var(--nav)] z-30 overflow-y-auto overscroll-contain bg-[#FFFDF9] animate-fadeIn [--nav:calc(4rem_+_max(1rem,env(safe-area-inset-bottom,0px))_+_2px)] sm:static sm:z-auto sm:overflow-visible sm:bg-transparent">
      {/* Main Container: On Desktop, centered inside a phone-shaped frame */}
      <div className="sm:mx-auto sm:max-w-md">
        {/* Phone Shaped Outer Frame on Desktop */}
        {/* On phones: no frame. From the sm breakpoint up: bezel, padding and notch appear. */}
        <div className="relative overflow-hidden bg-stone-950 sm:mx-auto sm:w-fit sm:rounded-[44px] sm:border-[10px] sm:border-stone-800 sm:p-3 sm:shadow-2xl">
          {/* Phone Speaker Notch / Island (desktop/tablet only) */}
          <div className="hidden sm:flex absolute top-4 left-1/2 -translate-x-1/2 w-28 h-4 bg-stone-900 rounded-full z-30 items-center justify-center">
            <div className="w-3 h-3 rounded-full bg-stone-950 mr-2" />
            <div className="w-10 h-1 bg-stone-800 rounded-full" />
          </div>

          {/* Screen Content Viewport */}
          <div ref={screenRef} className="relative h-[calc(100dvh_-_var(--nav))] w-full overflow-hidden bg-stone-900 flex flex-col justify-between sm:[--h:min(calc(100dvh_-_7rem),46rem)] sm:h-[var(--h)] sm:w-[calc(var(--h)*9/16)] sm:rounded-[36px]">
            {/* Camera Video or Image View */}
            <div className="absolute inset-0">
              {isCameraActive ? (
                <video
                  ref={(el) => {
                    (videoRef as React.MutableRefObject<HTMLVideoElement | null>).current = el;
                    if (el && stream && el.srcObject !== stream) {
                      el.srcObject = stream;
                      el.play().catch(() => {});
                    }
                  }}
                  autoPlay
                  playsInline
                  muted
                  onLoadedMetadata={(e) => {
                    e.currentTarget.play().catch(() => {});
                  }}
                  className="w-full h-full object-cover"
                />
              ) : selectedImage ? (
                <Image
                  src={selectedImage}
                  alt="Meal to analyze"
                  fill
                  priority
                  className="object-cover"
                  sizes="(max-width: 640px) 100vw, 400px"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-stone-900 text-stone-300">
                  <CameraIcon className="w-12 h-12 text-stone-500 mb-3" />
                  <p className="text-base font-bold text-white">{t.camera.emptyHint}</p>
                </div>
              )}

              {/* Tinted Dimming Overlay during analysis */}
              <div className="absolute inset-0 bg-stone-950/20 pointer-events-none" />

              {/* Circular Plate Targeting Reticle */}
              <div
                className={`absolute left-1/2 top-1/2 aspect-square w-[78%] -translate-x-1/2 -translate-y-1/2 border-4 border-dashed rounded-full pointer-events-none flex items-center justify-center transition-opacity ${analysisResult || (!isCameraActive && !selectedImage) ? 'opacity-0' : 'border-white/50'
                  }`}
              >
                <span className="text-xs font-bold text-white/80 bg-stone-900/60 backdrop-blur-xs px-3 py-1 rounded-full uppercase tracking-wider">
                  {language === 'th' ? 'จัดจานอาหารให้อยู่ในกรอบ' : 'Align Plate Here'}
                </span>
              </div>

              {/* OVERLAY: Colored Dotted Zones & Floating Speech Bubbles when Analyzed */}
              {analysisResult && (
                <div className="absolute inset-0 pointer-events-none z-20">
                  {(() => {
                    const { plateEllipse, shapes, initialBubbles } = overlayData;

                    const shapeColors = {
                      mint: 'stroke-emerald-400 fill-emerald-500/10',
                      peach: 'stroke-orange-400 fill-orange-500/10',
                      butter: 'stroke-amber-300 fill-amber-400/10',
                    };
                    const bubbleColors = {
                      mint: 'bg-emerald-500 text-white border-emerald-300',
                      peach: 'bg-orange-500 text-white border-orange-300',
                      butter: 'bg-amber-400 text-amber-950 border-amber-300',
                    };

                    return shapes.map(({ zone, shape }, i) => (
                      <React.Fragment key={zone.id}>
                        {/* Angled polygon outline that follows the food */}
                        <svg
                          className="absolute inset-0 h-full w-full"
                          viewBox="0 0 100 100"
                          preserveAspectRatio="none"
                          aria-hidden="true"
                        >
                          {plateEllipse && (
                            <defs>
                              <clipPath id={`bowl-clip-${i}`}>
                                <ellipse
                                  cx={plateEllipse.cx}
                                  cy={plateEllipse.cy}
                                  rx={plateEllipse.rx}
                                  ry={plateEllipse.ry}
                                />
                              </clipPath>
                            </defs>
                          )}
                          <g clipPath={plateEllipse ? `url(#bowl-clip-${i})` : undefined}>
                            <polygon
                              points={shape.points.map((p) => `${p.x},${p.y}`).join(' ')}
                              strokeLinejoin="round"
                              vectorEffect="non-scaling-stroke"
                              className={`stroke-2 animate-dash-pulse ${shapeColors[zone.color]}`}
                            />
                          </g>
                        </svg>

                        {/* Short speech bubble: portion tip with food name (no nutrient text) */}
                        <div
                          ref={(el) => {
                            bubbleRefs.current[zone.id] = el;
                          }}
                          className="absolute w-max max-w-[58%] -translate-x-1/2 -translate-y-full transition-[left,top] duration-150 ease-out"
                          style={{
                            left: `${(resolvedBubbles[zone.id] ?? initialBubbles[zone.id]).x}%`,
                            top: `${(resolvedBubbles[zone.id] ?? initialBubbles[zone.id]).y}%`,
                          }}
                        >
                          <div
                            className={`line-clamp-2 break-words text-center text-[15px] sm:text-base leading-snug font-black px-3.5 py-1.5 rounded-2xl shadow-lg border-2 ${bubbleColors[zone.color]}`}
                          >
                            {portionAdvice(zone, language)}
                          </div>
                        </div>
                      </React.Fragment>
                    ));
                  })()}
                </div>
              )}
            </div>

            {/* Top Toolbar overlay on screen */}
            <div ref={topToolbarRef} className="relative z-30 p-3 sm:pt-10 flex flex-col gap-2 text-white">
              {/* Row 1: status, date, camera on/off */}
              <div className="flex items-center justify-between gap-2">
                {(isCameraActive || selectedImage) && (
                  <span className="text-xs font-bold bg-stone-900/70 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/20 whitespace-nowrap">
                    {isCameraActive ? t.camera.liveLens : t.camera.yourPhoto}
                  </span>
                )}

                <div
                  suppressHydrationWarning
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-stone-900/80 backdrop-blur-md border border-white/20 text-white text-xs font-bold shadow-md whitespace-nowrap"
                >
                  <CalendarIcon className="w-3 h-3 text-emerald-400" />
                  <span suppressHydrationWarning>{dateBadgeLabel}</span>
                </div>

                {isCameraActive ? (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="p-2 rounded-full bg-stone-900/70 hover:bg-stone-800 text-white border border-white/20 transition-colors cursor-pointer"
                    title={t.camera.stopCamera}
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startCamera}
                    className="flex items-center gap-1 text-xs font-bold bg-emerald-500 hover:bg-emerald-600 px-2.5 py-1 rounded-full text-white shadow-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <CameraIcon className="w-3.5 h-3.5" /> {t.camera.startCamera}
                  </button>
                )}
              </div>

              {/* Row 2: meal type */}
              <div className="flex items-center gap-1 rounded-2xl bg-stone-900/70 backdrop-blur-md border border-white/20 p-1">
                {MEAL_TYPES.map((type) => {
                  const isSelected = mealType === type.id;
                  return (
                    <button
                      key={type.id}
                      type="button"
                      onClick={() => setMealType(type.id)}
                      className={`flex-1 min-w-0 flex items-center justify-center gap-0.5 py-1.5 px-0.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        isSelected ? 'bg-emerald-500 text-white shadow-sm' : 'text-white/80 hover:bg-white/10'
                      }`}
                    >
                      <span>{type.icon}</span>
                      <span className="truncate">{t.camera.meals[type.id] || type.label}</span>
                    </button>
                  );
                })}
              </div>

              {cameraError && (
                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{t.camera.cameraErrorTitle}</p>
                    <p className="text-amber-800/90 mt-0.5">{cameraError}</p>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Actions Overlay on screen */}
            <div ref={bottomOverlayRef} className="relative z-30 p-4 pb-6 bg-gradient-to-t from-stone-950/95 via-stone-950/70 to-transparent">
              {isAnalyzing ? (
                <div className="flex flex-col items-center justify-center py-4 text-center">
                  <Mascot expression="thinking" size="sm" />
                  <p className="text-xs font-bold text-white mt-2 flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                    {t.camera.analyzingMeal}
                  </p>
                </div>
              ) : analysisError ? (
                <div className="space-y-2 rounded-2xl bg-white/95 p-3 text-stone-900 shadow-lg">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <p role="alert" className="break-words text-xs font-semibold">
                      {analysisError}
                    </p>
                  </div>
                  {needsLogin ? (
                    <Link
                      href="/login"
                      className="flex w-full items-center justify-center gap-2 rounded-full bg-emerald-500 py-2 text-xs font-bold text-white hover:bg-emerald-600"
                    >
                      {language === 'th' ? 'ไปหน้าเข้าสู่ระบบ' : 'Go to login'}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={handleAnalyze}
                      className="flex w-full items-center justify-center gap-2 rounded-full bg-emerald-500 py-2 text-xs font-bold text-white hover:bg-emerald-600"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> {t.camera.tryAgain}
                    </button>
                  )}
                </div>
              ) : analysisResult ? (
                <div className="space-y-3">
                  {/* Analysis Result Banner */}
                  <div className="bg-white/95 backdrop-blur-md rounded-2xl p-3 border-2 border-emerald-300 text-stone-900 shadow-lg">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center font-black text-emerald-800 text-xs">
                          ⭐
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <h4 className="text-xs font-bold text-stone-900">
                              {analysisResult.dishName}
                            </h4>
                            <span className="text-xs font-bold px-1.5 py-0.5 rounded-full bg-emerald-100/80 text-emerald-800">
                              {MEAL_TYPES.find((t) => t.id === mealType)?.icon}{' '}
                              {t.camera.meals[mealType] || mealType}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-emerald-700">
                            {t.camera.portionScoreValue} {calculatedTotals.portionScore} / 10
                          </span>
                        </div>
                      </div>

                      <div className="text-right text-xs">
                        <span className="font-extrabold text-orange-600 flex items-center gap-0.5 justify-end">
                          <Flame className="w-3 h-3" /> {calculatedTotals.calories} kcal
                        </span>
                        <span className="text-xs text-stone-500">
                          Na: {calculatedTotals.sodium_mg}mg
                        </span>
                      </div>
                    </div>
                  </div>

                  {saveFailed && (
                    <p role="alert" className="p-2.5 rounded-xl bg-rose-50 text-rose-800 text-xs font-semibold">
                      {t.common.saveFailed}
                    </p>
                  )}

                  {/* Actions inside viewfinder */}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAnalysisResult(null);
                        setVerifiedZones([]);
                      }}
                      disabled={isSaving}
                      className="px-3 py-2.5 rounded-full bg-stone-800 text-stone-300 text-xs font-bold hover:bg-stone-700 transition-colors cursor-pointer"
                    >
                      {t.camera.retake}
                    </button>
                    <button
                      type="button"
                      onClick={handleLogMeal}
                      disabled={isSaving || isLogged}
                      className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs sm:text-sm shadow-md transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isLogged ? (
                        <>
                          <CheckCircle className="w-4 h-4" /> {t.camera.loggedSuccess}
                        </>
                      ) : isSaving ? (
                        t.common.loading
                      ) : (
                        <>
                          {t.camera.logThisMeal} <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                /* Shutter row: Upload (left) - round main button (centre) - Retake (right) */
                <div className="grid grid-cols-3 items-start">
                  <div className="flex justify-start pl-2">{uploadButton}</div>

                  <div className="flex flex-col items-center gap-2">
                    {isCameraActive ? (
                      <>
                        <button
                          type="button"
                          onClick={capturePhoto}
                          aria-label="Take photo"
                          className="w-16 h-16 rounded-full border-4 border-white bg-white/20 p-1 shadow-lg active:scale-90 transition-transform cursor-pointer"
                        >
                          <span className="block w-full h-full rounded-full bg-white" />
                        </button>
                        <span className="text-xs font-bold text-white whitespace-nowrap">{t.camera.takePhoto}</span>
                      </>
                    ) : !selectedImage ? (
                      <>
                        <button
                          type="button"
                          onClick={startCamera}
                          aria-label={t.camera.startCamera}
                          className="w-16 h-16 rounded-full border-4 border-white bg-emerald-600 text-white flex items-center justify-center shadow-lg hover:bg-emerald-700 active:scale-90 transition-all cursor-pointer"
                        >
                          <CameraIcon className="w-7 h-7" />
                        </button>
                        <span className="text-xs font-bold text-white whitespace-nowrap">{t.camera.startCamera}</span>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={handleAnalyze}
                          aria-label="Scan and analyze plate"
                          className="w-16 h-16 rounded-full border-4 border-white bg-gradient-to-tr from-emerald-500 to-sky-500 text-white flex items-center justify-center shadow-lg hover:brightness-105 active:scale-90 transition-all cursor-pointer"
                        >
                          <Sparkles className="w-7 h-7" />
                        </button>
                        <span className="text-xs font-bold text-white whitespace-nowrap">{t.camera.scanMeal}</span>
                      </>
                    )}
                  </div>

                  <div className="flex justify-end pr-2">
                    {isCaptured && !isCameraActive && (
                      <button
                        type="button"
                        onClick={retakePhoto}
                        aria-label="Retake photo"
                        className="flex flex-col items-center gap-1 cursor-pointer select-none"
                      >
                        <span className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-white/60 bg-white/15 text-white backdrop-blur-md active:scale-90 transition-transform">
                          <RotateCcw className="w-5 h-5" />
                        </span>
                        <span className="text-xs font-bold text-white">{t.camera.retake}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* AI Food Verification & Portion Adjustment Card (Requirement 1) */}
        {analysisResult && verifiedZones.length > 0 && (
          <div className="mt-6 px-4 pb-6 sm:px-0 sm:pb-0">
            <Card variant="white" className="p-4 sm:p-5 border-2 border-emerald-300 shadow-md space-y-4 animate-fadeIn">
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-stone-200/80 pb-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full border border-emerald-200 mb-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" /> {t.camera.verificationBadge}
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-stone-900 tracking-tight">
                    {t.camera.verifyFoodsTitle}
                  </h3>
                  <p className="text-xs text-stone-600">
                    {t.camera.verifyFoodsSubtitle}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-xs font-black text-orange-600 flex items-center justify-end gap-1">
                    <Flame className="w-3.5 h-3.5" /> {calculatedTotals.calories} kcal
                  </span>
                  <span className="text-xs text-stone-500 block">
                    {t.home.score}: {calculatedTotals.portionScore}/10
                  </span>
                </div>
              </div>

              {/* List of detected items */}
              <div className="space-y-3.5">
                {verifiedZones.map((zone) => {
                  const isUncertain = zone.confidence !== 'high';
                  const isEditing = editingZoneId === zone.id;
                  const currentName = zone.userConfirmedName || zone.name;
                  const isOtherMode = isOtherActive[zone.id];

                  const presentNutrients = getPresentNutrients(zone, {
                    language,
                    context: 'foodBadge',
                    keys: trackedNutrients,
                  });

                  return (
                    <div
                      key={zone.id}
                      className={`rounded-2xl border-2 p-3 sm:p-3.5 transition-all ${
                        isUncertain
                          ? 'bg-amber-50/50 border-amber-300/90 shadow-2xs'
                          : 'bg-stone-50/80 border-stone-200 hover:border-emerald-200'
                      }`}
                    >
                      {/* Top row: Name, Edited Badge, Confidence Badge, Edit button */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm sm:text-base font-black text-stone-900">
                            {currentName}
                          </span>
                          {zone.isUserEdited && (
                            <span className="text-xs font-bold text-emerald-700 bg-emerald-100/70 px-1.5 py-0.5 rounded-md">
                              {t.camera.editedBadge}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {isUncertain ? (
                            <span className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-full">
                              <ShieldAlert className="w-3 h-3 text-amber-600" /> {t.camera.uncertainMatch}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-100/60 border border-emerald-200 px-2 py-0.5 rounded-full">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" /> {t.camera.confidentMatch}
                            </span>
                          )}

                          {/* Edit Button for confident items */}
                          {!isUncertain && (
                            <button
                              type="button"
                              onClick={() => setEditingZoneId(isEditing ? null : zone.id)}
                              className="p-1 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-200 transition-colors cursor-pointer"
                              title={t.camera.chooseAlternative}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Multi-Nutrient Badges with Exact Amounts */}
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {presentNutrients.map((item) => (
                          <span
                            key={item.def.key}
                            className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-xl border ${item.def.badgeClass}`}
                          >
                            <span>{item.label}</span>
                            <span className="font-black">
                              {item.value} {item.unit}
                            </span>
                          </span>
                        ))}
                      </div>

                      {/* If Uncertain OR User clicked Edit: Show selectable alternatives & custom other input */}
                      {(isUncertain || isEditing) && (
                        <div className="mt-2.5 pt-2 border-t border-stone-200/60 space-y-2">
                          <p className="text-xs font-bold text-stone-600">
                            {isUncertain
                              ? t.camera.uncertainPrompt
                              : t.camera.selectAlternativePrompt}
                          </p>

                          {/* Alternative Pills */}
                          <div className="flex flex-wrap gap-1.5">
                            {(zone.alternatives || [zone.name]).map((alt) => {
                              const isSelected = currentName.toLowerCase() === alt.toLowerCase();
                              return (
                                <button
                                  key={alt}
                                  type="button"
                                  onClick={() => {
                                    handleSelectAlternative(zone.id, alt);
                                    setEditingZoneId(null);
                                  }}
                                  className={`text-xs px-2.5 py-1 rounded-xl font-bold border transition-all cursor-pointer ${
                                    isSelected
                                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs scale-102'
                                      : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                                  }`}
                                >
                                  {isSelected ? '✓ ' : ''}{alt}
                                </button>
                              );
                            })}

                            {/* "+ Other" pill */}
                            <button
                              type="button"
                              onClick={() => setIsOtherActive((prev) => ({ ...prev, [zone.id]: !prev[zone.id] }))}
                              className={`text-xs px-2.5 py-1 rounded-xl font-bold border transition-all cursor-pointer ${
                                isOtherMode
                                  ? 'bg-sky-600 text-white border-sky-600'
                                  : 'bg-sky-50 text-sky-800 border-sky-300 hover:bg-sky-100'
                              }`}
                            >
                              {t.camera.otherCustomBtn}
                            </button>
                          </div>

                          {/* Custom food name text field if + Other is active */}
                          {isOtherMode && (
                            <div className="flex items-center gap-2 pt-1 animate-fadeIn">
                              <input
                                type="text"
                                placeholder={t.camera.customPlaceholder}
                                value={customFoodInputs[zone.id] || ''}
                                onChange={(e) =>
                                  setCustomFoodInputs((prev) => ({ ...prev, [zone.id]: e.target.value }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && customFoodInputs[zone.id]?.trim()) {
                                    handleSelectAlternative(zone.id, customFoodInputs[zone.id].trim());
                                    setEditingZoneId(null);
                                  }
                                }}
                                className="flex-1 text-xs bg-white border-2 border-sky-300 rounded-xl px-3 py-1.5 focus:outline-emerald-500 text-stone-900"
                              />
                              <button
                                type="button"
                                disabled={!customFoodInputs[zone.id]?.trim()}
                                onClick={() => {
                                  if (customFoodInputs[zone.id]?.trim()) {
                                    handleSelectAlternative(zone.id, customFoodInputs[zone.id].trim());
                                    setEditingZoneId(null);
                                  }
                                }}
                                className="text-xs font-bold px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white transition-colors disabled:opacity-40 cursor-pointer"
                              >
                                {t.camera.applyBtn}
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Estimated Portion Slider (No confirmation required by default) */}
                      <div className="mt-3 pt-2.5 border-t border-stone-200/60">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-bold text-stone-700 flex items-center gap-1">
                            <Sliders className="w-3 h-3 text-stone-500" /> {t.camera.estimatedPortionLabel}
                          </span>
                          <span className="font-extrabold text-stone-900 bg-white px-2 py-0.5 rounded-md border border-stone-200">
                            {zone.actualRatio}% {t.camera.ofPlate} (~{zone.estimatedGrams || Math.round(zone.actualRatio * 3.5)}{t.common.grams})
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-xs text-stone-400 font-bold">10%</span>
                          <input
                            type="range"
                            min="10"
                            max="80"
                            step="5"
                            value={zone.actualRatio}
                            onChange={(e) => handlePortionChange(zone.id, Number(e.target.value))}
                            className="w-full accent-emerald-600 cursor-pointer h-1.5 bg-stone-200 rounded-lg"
                            aria-label={`Adjust estimated portion for ${currentName}`}
                          />
                          <span className="text-xs text-stone-400 font-bold">80%</span>
                        </div>

                        <div className="flex items-center justify-between mt-1 text-xs text-stone-500">
                          <span>{t.camera.detectedNutrientsLabel}: {presentNutrients.length}</span>
                          <span className="text-emerald-700 font-semibold">{t.camera.updatesInstantly}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Meal Result Report Summary */}
              <div className="rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-sky-50/60 p-4 space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full border border-emerald-200 mb-1">
                      <ClipboardList className="w-3.5 h-3.5 text-emerald-700" /> {t.camera.resultReportBadge}
                    </div>
                    <h4 className="text-base font-black text-stone-900">
                      {t.camera.resultReportTitle}
                    </h4>
                    <p className="text-xs text-stone-600">
                      {t.camera.resultReportSubtitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border-2 border-emerald-300 text-emerald-800 text-xs font-black shadow-2xs">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                    <span>{calculatedTotals.portionScore} / 10</span>
                  </div>
                </div>

                {/* Total Dish Nutrients (Full Plate) */}
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-stone-500 mb-2">
                    {t.camera.nutrientTotalsTitle}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {getPresentNutrients(
                      { nutrients: calculatedTotals.nutrients },
                      {
                        language,
                        context: 'report',
                        keys: trackedNutrients,
                        includeZero: true,
                      }
                    ).map((item) => (
                      <div
                        key={item.def.key}
                        className={`rounded-xl border px-3 py-2 flex flex-col justify-between ${item.def.badgeClass}`}
                      >
                        <span className="text-xs font-bold opacity-85">{item.label}</span>
                        <span className="text-base font-black tracking-tight mt-0.5">
                          {item.value.toLocaleString()} <span className="text-xs font-bold">{item.unit}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Real-Time Recommended Portion Nutrients */}
                <div className="rounded-xl border-2 border-emerald-200/90 bg-emerald-50/60 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                    <p className="text-xs font-black uppercase tracking-wider text-emerald-800">
                      ✨ {t.camera.recommendedPortionTitle}
                    </p>
                    <span className="text-xs font-semibold text-emerald-700">
                      {t.camera.recommendedPortionHint}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {getPresentNutrients(
                      { nutrients: calculatedTotals.recommendedNutrients },
                      {
                        language,
                        context: 'report',
                        keys: trackedNutrients,
                        includeZero: true,
                      }
                    ).map((item) => (
                      <div
                        key={item.def.key}
                        className="rounded-xl border border-emerald-200 bg-white px-3 py-2 flex flex-col justify-between shadow-2xs"
                      >
                        <span className="text-xs font-bold text-stone-600">{item.label}</span>
                        <span className="text-base font-black tracking-tight text-emerald-900 mt-0.5">
                          {item.value.toLocaleString()} <span className="text-xs font-bold text-emerald-700">{item.unit}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* AI Feedback & Recommendations */}
                {(analysisResult.friendlyFeedback || (analysisResult.recommendations && analysisResult.recommendations.length > 0)) && (
                  <div className="space-y-2 pt-1 border-t border-emerald-200/70">
                    {analysisResult.friendlyFeedback && (
                      <div className="rounded-xl bg-white/90 border border-stone-200 p-2.5 text-xs text-stone-700 flex items-start gap-2">
                        <Sparkles className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-extrabold text-stone-900 block">{t.camera.aiFeedbackTitle}</span>
                          <p className="mt-0.5 leading-relaxed">{analysisResult.friendlyFeedback}</p>
                        </div>
                      </div>
                    )}

                    {analysisResult.recommendations && analysisResult.recommendations.length > 0 && (
                      <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-2.5 text-xs text-amber-950">
                        <div className="flex items-center gap-1.5 font-extrabold mb-1">
                          <Lightbulb className="w-3.5 h-3.5 text-amber-600" />
                          <span>{t.camera.recommendationsTitle}</span>
                        </div>
                        <ul className="list-disc list-inside space-y-0.5 text-amber-900/90">
                          {analysisResult.recommendations.map((rec, idx) => (
                            <li key={idx}>{rec}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Primary Action Button */}
              <div className="pt-2">
                {saveFailed && (
                  <p role="alert" className="mb-2 p-3 rounded-2xl bg-rose-50 text-rose-800 text-sm font-semibold">
                    {t.common.saveFailed}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleLogMeal}
                  disabled={isSaving || isLogged}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-md transition-all cursor-pointer disabled:opacity-50"
                >
                  {isLogged ? (
                    <>
                      <CheckCircle className="w-4 h-4" /> {t.camera.loggingRedirecting}
                    </>
                  ) : isSaving ? (
                    t.common.loading
                  ) : (
                    <>
                      {t.camera.confirmFoodsAndLog} ({calculatedTotals.calories} {t.common.calories}) <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
                <p className="text-center text-xs text-stone-500 mt-1.5">
                  {t.camera.pendingLogFooter}
                </p>
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

function CameraFallback() {
  const { language } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-3">
      <RefreshCw className="w-8 h-8 text-emerald-500 animate-spin" />
      <p className="text-sm font-semibold text-stone-500">
        {language === 'th' ? 'กำลังโหลดกล้อง Magic Plate...' : 'Loading Magic Plate Vision...'}
      </p>
    </div>
  );
}

export default function CameraPage() {
  const router = useRouter();
  const [canEnter, setCanEnter] = useState(false);

  // Log in (and finish setup) before the camera opens, so nobody takes a photo for nothing
  useEffect(() => {
    let cancelled = false;
    DataLayer.getEntryStep().then((step) => {
      if (cancelled) return;
      if (step === 'login') router.replace('/login');
      else if (step === 'welcome') router.replace('/welcome');
      else setCanEnter(true);
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (!canEnter) return <CameraFallback />;
  return (
    <Suspense fallback={<CameraFallback />}>
      <CameraContent />
    </Suspense>
  );
}
