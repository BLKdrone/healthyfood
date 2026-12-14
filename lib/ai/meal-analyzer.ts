'use server';

import { ApiError, GoogleGenAI, Type, Schema } from '@google/genai';
import { extractNutrientMap, sumNutrientMaps, TRACKED_NUTRIENTS } from '@/lib/nutrition/nutrients';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';

export interface PlateZone {
  id: string;
  name: string;
  category: 'veggies' | 'protein' | 'carbs';
  targetRatio: number; // e.g. 50%
  actualRatio: number; // e.g. 35%
  status: 'optimal' | 'increase' | 'decrease';
  color: 'mint' | 'peach' | 'butter';
  bubbleMessage: string;
  boxCoords: {
    top: number; // percentage from top 0-100
    left: number; // percentage from left 0-100
    width: number;
    height: number;
  };
  // Outline of the food region as 5-8 points (percent of the full image, 0-100).
  polygon: { x: number; y: number }[];
  // AI Verification & Nutrition Attributes
  confidence?: 'high' | 'medium' | 'low';
  alternatives?: string[];
  estimatedGrams?: number;
  calories?: number;
  sodium_mg?: number;
  carbs_g?: number;
  protein_g?: number;
  /** Extensible nutrient map for this zone */
  nutrients?: Record<string, number>;
  isUserEdited?: boolean;
  userConfirmedName?: string;
}

// Bounding box of the bowl/plate itself, in percent of the full image (0-100).
export interface PlateArea {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface MealAnalysisResult {
  plate?: PlateArea;
  dishName: string;
  portionScore: number;
  calories: number;
  sodium_mg: number;
  carbs_g: number;
  protein_g: number;
  /** Extensible nutrient totals for the whole meal */
  nutrients?: Record<string, number>;
  zones: PlateZone[];
  friendlyFeedback: string;
  recommendations: string[];
}

// Optional nutrients (fat, sugar, fiber, ...) come from the nutrient registry, so adding one
// there automatically asks the AI for it. Core nutrients have their own fields below.
const OPTIONAL_NUTRIENTS = TRACKED_NUTRIENTS.filter((d) => !d.core);
const optionalNutrientSchema: Record<string, Schema> = Object.fromEntries(
  OPTIONAL_NUTRIENTS.map((d) => [
    d.key,
    { type: Type.NUMBER, description: `Estimated ${d.labelEn.toLowerCase()} in ${d.unitEn} for this component` },
  ])
);
const optionalNutrientPromptList = OPTIONAL_NUTRIENTS.map((d) => d.key).join(', ');

const responseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    dishName: { type: Type.STRING },
    portionScore: { type: Type.NUMBER, description: 'Score out of 10' },
    calories: { type: Type.NUMBER },
    sodium_mg: { type: Type.NUMBER },
    carbs_g: { type: Type.NUMBER },
    protein_g: { type: Type.NUMBER },
    plate: {
      type: Type.OBJECT,
      description:
        'Bounding box of the whole bowl or plate that holds the food (its outer rim), on a 0-1000 scale relative to the full input image: 0 is the top/left edge, 1000 the bottom/right edge.',
      properties: {
        ymin: { type: Type.NUMBER, minimum: 0, maximum: 1000 },
        xmin: { type: Type.NUMBER, minimum: 0, maximum: 1000 },
        ymax: { type: Type.NUMBER, minimum: 0, maximum: 1000 },
        xmax: { type: Type.NUMBER, minimum: 0, maximum: 1000 },
      },
      propertyOrdering: ['ymin', 'xmin', 'ymax', 'xmax'],
      required: ['ymin', 'xmin', 'ymax', 'xmax'],
    },
    zones: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: ['veggies', 'protein', 'carbs'],
          },
          targetRatio: {
            type: Type.NUMBER,
            description: 'Ideal percent of a balanced plate, from 0 to 100. Write 25 for 25%, never 0.25',
          },
          actualRatio: {
            type: Type.NUMBER,
            description: 'Percent of the food on the plate that this zone covers, from 0 to 100. Write 35 for 35%, never 0.35',
          },
          status: {
            type: Type.STRING,
            enum: ['optimal', 'increase', 'decrease'],
          },
          color: { type: Type.STRING, enum: ['mint', 'peach', 'butter'] },
          confidence: {
            type: Type.STRING,
            enum: ['high', 'medium', 'low'],
            description: 'AI confidence for this food item identification',
          },
          alternatives: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2 to 4 selectable food alternatives if uncertain or ambiguous, e.g. Tonkatsu Pork, Tonkatsu Chicken, Fried Fish',
          },
          estimatedGrams: { type: Type.NUMBER, description: 'Estimated portion in grams' },
          calories: { type: Type.NUMBER, description: 'Estimated calories for this component' },
          sodium_mg: { type: Type.NUMBER, description: 'Estimated sodium in mg for this component' },
          carbs_g: { type: Type.NUMBER, description: 'Estimated carbs in g for this component' },
          protein_g: { type: Type.NUMBER, description: 'Estimated protein in g for this component' },
          ...optionalNutrientSchema,
          bubbleMessage: {
            type: Type.STRING,
            description: 'Very short speech-bubble tip, max 28 characters, with one emoji. Example: "Eat more veggies 🥦"',
          },
          polygon: {
            type: Type.ARRAY,
            description:
              'Tight outline of ONLY this food region (not the plate, bowl or background), 6 to 10 points in clockwise order, hugging the real edge of the food with angled corners. Each point is {y, x} on a 0-1000 scale relative to the full input image: y=0 is the top edge, y=1000 the bottom edge, x=0 the left edge, x=1000 the right edge.',
            minItems: '6',
            maxItems: '10',
            items: {
              type: Type.OBJECT,
              properties: {
                y: { type: Type.NUMBER, description: 'Vertical position, 0 (top) to 1000 (bottom)', minimum: 0, maximum: 1000 },
                x: { type: Type.NUMBER, description: 'Horizontal position, 0 (left) to 1000 (right)', minimum: 0, maximum: 1000 },
              },
              propertyOrdering: ['y', 'x'],
              required: ['y', 'x'],
            },
          },
        },
        required: [
          'id',
          'name',
          'category',
          'targetRatio',
          'actualRatio',
          'status',
          'color',
          'bubbleMessage',
          'polygon',
        ],
      },
    },
    friendlyFeedback: { type: Type.STRING },
    recommendations: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    'dishName',
    'plate',
    'portionScore',
    'calories',
    'sodium_mg',
    'carbs_g',
    'protein_g',
    'zones',
    'friendlyFeedback',
    'recommendations',
  ],
};

/** Extracts and parses JSON from Gemini text, tolerating markdown fences or stray wrapper text. */
function parseMealJson(text: string) {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('AI returned an invalid JSON response.');
  }
}

/** The AI sometimes sends plate shares as fractions (0.35) instead of percentages (35). Returns percentages. */
function toPercentages(shares: number[]): number[] {
  const areFractions = shares.some((n) => n > 0) && shares.every((n) => !(n > 1));
  return areFractions ? shares.map((n) => Math.round(n * 100)) : shares;
}

function isNonRetryableApiError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  const status = (error as { status?: number }).status;
  return status === 400 || status === 401 || status === 403 || status === 404;
}

/**
 * Analyzes a meal with Gemini. Configuration and API errors are surfaced to the caller.
 * Accepts optional language parameter ('en' | 'th' | etc.) to tailor the response language.
 */
export async function analyzeMeal(
  imageSource: string | File,
  language: 'en' | 'th' = 'en'
): Promise<MealAnalysisResult> {
  // Only signed-in users may use the Gemini key. In local demo mode (no Supabase) scanning stays open.
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const user = supabase ? (await supabase.auth.getUser()).data.user : null;
    if (!user) {
      throw new Error('Please log in to scan meals.');
    }
  }

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing. Add it to .env.local and restart the dev server.');
  }
  if (typeof imageSource !== 'string' || !imageSource.startsWith('data:')) {
    throw new Error('Meal image must be provided as a data URL.');
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        retryOptions: { attempts: 1 },
      },
    });
    const [mimePrefix, base64Data] = imageSource.split(',', 2);
    const mimeType = mimePrefix?.match(/:(.*?);/)?.[1] || 'image/jpeg';
    if (!base64Data) throw new Error('Meal image data is empty or invalid.');

    const languagePrompt =
      language === 'th'
        ? 'IMPORTANT: Return all text fields (dishName, zone names, bubbleMessage, friendlyFeedback, and recommendations) in warm, encouraging Thai (ภาษาไทย). Keep each bubbleMessage under 28 characters.'
        : 'Provide all natural language text (dishName, zone names, bubbleMessage, friendlyFeedback, recommendations) in friendly English. Keep each bubbleMessage under 28 characters.';

    const generateContent = (model: string) =>
      ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
              {
                text: `Analyze the food visible in this meal image and return valid JSON matching the schema. Estimate total dish and per-zone calories, carbs_g, protein_g, and sodium_mg. IMPORTANT: Many foods contain multiple nutrients (for example, breaded fried chicken/tonkatsu contains protein_g, carbs_g from breading, and sodium_mg from seasoning; grains/rice contain carbs_g and some protein_g). Estimate EVERY nutrient present in EACH individual zone accurately rather than putting zero for secondary nutrients. For each zone also estimate ${optionalNutrientPromptList} (use 0 only when the food truly contains none). Return at least one zone for the visible food; include a separate zone for each visible vegetable, protein, or carbohydrate region. Never return an empty zones array. First return plate: the bounding box of the whole bowl or plate (its outer rim) as ymin, xmin, ymax, xmax on a 0-1000 scale. For each zone, return a polygon of 6 to 10 {y, x} points on a 0-1000 scale (y=0 top, y=1000 bottom, x=0 left, x=1000 right, relative to the full input image) that tightly traces only that food, staying on the food and strictly inside the plate or bowl rim, never on the table or background. For each zone set confidence ("high", "medium", or "low"). If confidence is medium or low, or if the food could easily be another dish (e.g. pork vs chicken cutlet, fried fish, tofu), list 2 to 4 likely alternatives. For each zone set actualRatio to the percent of the food on the plate that this zone covers (all zones together should add up to about 100), and targetRatio to the ideal percent for a balanced plate (veggies 50, protein 25, carbs 25). Write both as whole percent numbers from 0 to 100 (35, never 0.35). ${languagePrompt} Give a portion score from 0 to 10 and friendly feedback.`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: responseSchema,
        },
      });

    const attemptModels: Array<{ model: string; delayMs: number }> = [
      { model: 'gemini-3.1-flash-lite', delayMs: 0 },
      { model: 'gemini-3.1-flash-lite', delayMs: 600 },
      { model: 'gemini-3.5-flash-lite', delayMs: 900 },
    ];

    let raw:
      | (Omit<MealAnalysisResult, 'zones' | 'plate'> & {
          plate?: { ymin: number; xmin: number; ymax: number; xmax: number };
          zones: Array<Omit<PlateZone, 'boxCoords' | 'polygon'> & { polygon?: { x: number; y: number }[] }>;
        })
      | null = null;
    let lastError: unknown = null;

    for (const attempt of attemptModels) {
      if (attempt.delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, attempt.delayMs));
      }
      try {
        const response = await generateContent(attempt.model);
        const responseText = response.text || '';
        if (!responseText.trim()) {
          throw new Error(`Empty response from ${attempt.model}.`);
        }
        const parsed = parseMealJson(responseText) as Omit<MealAnalysisResult, 'zones' | 'plate'> & {
          plate?: { ymin: number; xmin: number; ymax: number; xmax: number };
          zones: Array<Omit<PlateZone, 'boxCoords' | 'polygon'> & { polygon?: { x: number; y: number }[] }>;
        };
        if (!Array.isArray(parsed.zones) || parsed.zones.length === 0) {
          throw new Error(`${attempt.model} returned no plate zones.`);
        }
        raw = parsed;
        break;
      } catch (err: unknown) {
        lastError = err;
        console.warn(`Meal scan attempt (${attempt.model}) failed:`, err instanceof Error ? err.message : err);
        if (isNonRetryableApiError(err)) {
          throw err;
        }
      }
    }

    if (!raw) {
      throw lastError instanceof Error ? lastError : new Error('All AI meal analysis attempts failed.');
    }

    const defaultAlternatives: Record<string, string[]> =
      language === 'th'
        ? {
            veggies: ['ผักลวกสุขภาพ', 'สลัดผักรวมกรอบ', 'ผักกาดขาวและบรอกโคลีต้ม', 'ผักย่างรวมมิตร'],
            protein: ['อกไก่ย่างสมุนไพร', 'ปลาแซลมอนย่างเกลือ', 'ทงคัตสึหมูทอดกรอบ', 'ปลากะพงทอดน้ำปลา', 'สเต็กเต้าหู้ย่างซอส'],
            carbs: ['ข้าวหอมมะลิสวย', 'ข้าวกล้องไรซ์เบอร์รี่', 'มันฝรั่งอบสมุนไพร', 'ข้าวโพดและควินัว'],
          }
        : {
            veggies: ['Steamed Garden Vegetables', 'Crispy Fresh Greens', 'Roasted Zucchini & Carrots', 'Kale & Spinach Medley'],
            protein: ['Herb Grilled Chicken', 'Pan-Seared Salmon', 'Crispy Pork Tonkatsu', 'Golden Fried Fish', 'Glazed Tofu Steak'],
            carbs: ['Steamed Jasmine Rice', 'Whole Grain Brown Rice', 'Roasted Baby Potatoes', 'Quinoa & Barley Bowl'],
          };

    const clamp = (n: number) => Math.min(100, Math.max(0, n));
    const actualRatios = toPercentages(raw.zones.map((z) => z.actualRatio));
    const targetRatios = toPercentages(raw.zones.map((z) => z.targetRatio));
    const rawZones = raw.zones.map((z, i) => ({ ...z, actualRatio: actualRatios[i], targetRatio: targetRatios[i] }));
    const zones: PlateZone[] = rawZones.flatMap((zone) => {
      // Gemini returns 0-1000 coordinates; convert to percent of the full image.
      const polygon = (zone.polygon ?? [])
        .filter((pt) => Number.isFinite(pt?.x) && Number.isFinite(pt?.y))
        .map((pt) => ({ x: clamp(pt.x / 10), y: clamp(pt.y / 10) }));
      if (polygon.length < 3) return [];

      const xs = polygon.map((pt) => pt.x);
      const ys = polygon.map((pt) => pt.y);
      const left = Math.min(...xs);
      const top = Math.min(...ys);

      const isAmbiguous = /cutlet|fry|fried|katsu|patty|nugget|curry|stew|fillet|pork|beef|fish|ทอด|ชุบแป้ง|แกง/i.test(zone.name);
      const confidence: 'high' | 'medium' | 'low' =
        zone.confidence === 'high' || zone.confidence === 'medium' || zone.confidence === 'low'
          ? zone.confidence
          : isAmbiguous
          ? 'medium'
          : 'high';

      const alternatives = (Array.isArray(zone.alternatives) && zone.alternatives.length > 0)
        ? Array.from(new Set([zone.name, ...zone.alternatives]))
        : Array.from(new Set([zone.name, ...(defaultAlternatives[zone.category] || [])]));

      const ratioFrac = (zone.actualRatio || 30) / 100;
      const zCalories = zone.calories && zone.calories > 0 ? zone.calories : Math.round((raw.calories || 500) * ratioFrac);
      const zSodium = zone.sodium_mg && zone.sodium_mg > 0 ? zone.sodium_mg : Math.round((raw.sodium_mg || 400) * ratioFrac);
      const zCarbs = zone.carbs_g !== undefined ? zone.carbs_g : Math.round((raw.carbs_g || 45) * ratioFrac);
      const zProtein = zone.protein_g !== undefined ? zone.protein_g : Math.round((raw.protein_g || 25) * ratioFrac);
      // Collect the optional nutrients the AI returned as separate fields (fat_g, sugar_g, ...).
      const optionalNutrients: Record<string, number> = {};
      for (const def of OPTIONAL_NUTRIENTS) {
        const value = (zone as unknown as Record<string, unknown>)[def.key];
        if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
          optionalNutrients[def.key] = value;
        }
      }
      const nutrients = extractNutrientMap({
        calories: zCalories,
        sodium_mg: zSodium,
        carbs_g: zCarbs,
        protein_g: zProtein,
        nutrients: { ...zone.nutrients, ...optionalNutrients },
      });

      return [
        {
          ...zone,
          confidence,
          alternatives,
          calories: zCalories,
          sodium_mg: zSodium,
          carbs_g: zCarbs,
          protein_g: zProtein,
          nutrients,
          estimatedGrams: zone.estimatedGrams || Math.round(ratioFrac * 350),
          polygon,
          boxCoords: { top, left, width: Math.max(...xs) - left, height: Math.max(...ys) - top },
        },
      ];
    });

    if (zones.length === 0) {
      throw new Error('Gemini returned no plate zones. Please try another meal image.');
    }

    let plate: PlateArea | undefined;
    const pl = raw.plate;
    if (pl && [pl.ymin, pl.xmin, pl.ymax, pl.xmax].every(Number.isFinite)) {
      const top = clamp(Math.min(pl.ymin, pl.ymax) / 10);
      const left = clamp(Math.min(pl.xmin, pl.xmax) / 10);
      const bottom = clamp(Math.max(pl.ymin, pl.ymax) / 10);
      const right = clamp(Math.max(pl.xmin, pl.xmax) / 10);
      if (bottom - top > 5 && right - left > 5) {
        plate = { top, left, width: right - left, height: bottom - top };
      }
    }

    return {
      ...raw,
      plate,
      zones,
      nutrients: sumNutrientMaps(zones),
    };
  } catch (error: unknown) {
    // Avoid logging the whole error object because it may contain the image payload.
    const message = error instanceof Error ? error.message.slice(0, 300) : 'Unknown error occurred.';
    console.error('Gemini API Error:', message);
    throw new Error(`Gemini meal analysis failed: ${message}`);
  }
}
