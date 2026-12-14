'use client';

import React, { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { PortionCard } from '@/components/ui/PortionCard';
import { Mascot, type MascotExpression } from '@/components/mascot/Mascot';
import { StreakModal } from '@/components/streak/StreakModal';
import { fireConfetti } from '@/components/effects/Confetti';
import { formatDateKey } from '@/components/calendar/MealPlannerCalendar';
import { DataLayer } from '@/lib/data-layer';
import type { Meal, Profile } from '@/lib/mock-data';
import { useNutrientLimits } from '@/lib/nutrition/useNutrientLimits';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { sumNutrientMaps, TRACKED_NUTRIENTS } from '@/lib/nutrition/nutrients';
import { useTrackedNutrients } from '@/lib/nutrition/useTrackedNutrients';
import {
  Flame,
  Award,
  Camera,
  Utensils,
  Lightbulb,
  PlusCircle,
  TrendingUp,
  Droplet,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Clock,
  BarChart3,
  MessageCircle,
} from 'lucide-react';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MONTH_NAMES_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const DAY_NAMES_TH = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

function formatFriendlyDate(date: Date, lang: string): string {
  if (lang === 'th') {
    return `${DAY_NAMES_TH[date.getDay()]}, ${date.getDate()} ${MONTH_NAMES_TH[date.getMonth()]}`;
  }
  return `${DAY_NAMES[date.getDay()]}, ${MONTH_NAMES[date.getMonth()]} ${date.getDate()}`;
}

function formatDisplayDate(date: Date, lang: string): string {
  if (lang === 'th') {
    return `${date.getDate()} ${MONTH_NAMES_TH[date.getMonth()]} ${date.getFullYear() + 543}`;
  }
  return `${date.getDate()} ${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
}

/** Same hours as the Next Meal page */
function getNextMainMeal(): 'breakfast' | 'lunch' | 'dinner' {
  const hour = new Date().getHours();
  if (hour >= 4 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  return 'dinner';
}

function HomePageContent() {
  const { t, language } = useTranslation();
  const trackedNutrients = useTrackedNutrients();
  // Daily amounts: general guideline (free plan) or doctor-set (subscription)
  const limits = useNutrientLimits();
  const searchParams = useSearchParams();
  const dateParam = searchParams.get('date');
  const mealParam = searchParams.get('meal');
  const celebrateParam = searchParams.get('celebrate');
  const router = useRouter();

  const [profile, setProfile] = useState<Profile | null>(null);
  // The profile and meals arrive together
  const isLoaded = profile !== null;

  // Patients: unread messages from their doctor (shown as a banner)
  const [chatBanner, setChatBanner] = useState<{ count: number; name: string } | null>(null);
  useEffect(() => {
    if (!profile || profile.role === 'doctor') return;
    let cancelled = false;
    (async () => {
      const chat = await DataLayer.getMyChat();
      if (!chat) return;
      const count = await DataLayer.getUnreadChatCount();
      if (!cancelled) setChatBanner({ count, name: chat.doctorName });
    })();
    return () => {
      cancelled = true;
    };
  }, [profile]);

  // Doctors land on their patient list. A plain visit to "/home" sends them to
  // /doctor; links that carry params (e.g. "/home?me=1", or the camera's
  // "/home?date=...&celebrate=true") keep them on their own meal page.
  useEffect(() => {
    if (profile?.role === 'doctor' && !searchParams.toString()) {
      router.replace('/doctor');
    }
  }, [profile, searchParams, router]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [waterGlasses, setWaterGlasses] = useState<number>(6);
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      const [y, m, d] = dateParam.split('-').map(Number);
      const dObj = new Date(y, m - 1, d);
      if (!isNaN(dObj.getTime())) return dObj;
    }
    return new Date();
  });
  const [isStreakModalOpen, setIsStreakModalOpen] = useState(false);
  const [mascotMood, setMascotMood] = useState<MascotExpression>('happy');

  useEffect(() => {
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      const [y, m, d] = dateParam.split('-').map(Number);
      const dObj = new Date(y, m - 1, d);
      if (!isNaN(dObj.getTime())) {
        setSelectedDate(dObj);
      }
    }
  }, [dateParam]);

  useEffect(() => {
    // Wait for the data, so the window never shows a 0-day streak first
    if (celebrateParam === 'true' && isLoaded) {
      setIsStreakModalOpen(true);
      setMascotMood('celebrating');
      fireConfetti({ particleCount: 40 });
    }
  }, [celebrateParam, isLoaded]);

  const closeStreakModal = () => {
    setIsStreakModalOpen(false);
    if (celebrateParam) {
      // Celebrate once: take it out of the address ("me" keeps doctors on this page)
      const params = new URLSearchParams(searchParams.toString());
      params.delete('celebrate');
      window.history.replaceState(null, '', `/home?${params.toString() || 'me=1'}`);
    }
  };

  useEffect(() => {
    async function loadData() {
      const p = await DataLayer.getProfile();
      const m = await DataLayer.getMeals();
      setProfile(p);
      setMeals(m);
    }
    loadData();

    const handleProfileUpdate = () => {
      DataLayer.getProfile().then(setProfile);
    };
    const handleMealsUpdate = () => {
      DataLayer.getMeals().then(setMeals);
    };

    window.addEventListener('plate_pal_profile_update', handleProfileUpdate);
    window.addEventListener('plate_pal_meals_updated', handleMealsUpdate);

    return () => {
      window.removeEventListener('plate_pal_profile_update', handleProfileUpdate);
      window.removeEventListener('plate_pal_meals_updated', handleMealsUpdate);
    };
  }, []);

  // Filter meals for the currently selected calendar date
  const displayedMeals = useMemo(
    () => DataLayer.filterMealsByDate(meals, selectedDate),
    [meals, selectedDate]
  );

  // Shows the meal's own day, then scrolls to it once its card is on the page
  const scrollToMealId = useRef<string | null>(null);
  const goToMeal = (mealId: string, loggedAt: string) => {
    scrollToMealId.current = mealId;
    setSelectedDate(new Date(loggedAt));
  };
  useEffect(() => {
    if (!scrollToMealId.current) return;
    document.getElementById(`meal-${scrollToMealId.current}`)?.scrollIntoView({ behavior: 'smooth' });
    scrollToMealId.current = null;
  }, [displayedMeals]);

  // "/home?meal=<id>" (from the popup) opens that meal once the meals have loaded
  useEffect(() => {
    const meal = mealParam ? meals.find((m) => m.id === mealParam) : undefined;
    if (!meal) return;
    const timer = window.setTimeout(() => {
      goToMeal(meal.id, meal.logged_at);
      // Drop the meal from the address, so the same link works again later
      window.history.replaceState(null, '', `/home?date=${formatDateKey(new Date(meal.logged_at))}`);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [mealParam, meals]);

  // Compute dynamic streak
  const streakInfo = useMemo(
    () => DataLayer.calculateStreak(meals, profile || undefined),
    [meals, profile]
  );

  const isToday = formatDateKey(selectedDate) === formatDateKey(new Date());
  const dateLabel = isToday
    ? t.common.today
    : formatFriendlyDate(selectedDate, language);

  // Separate confirmed vs pending intake meals
  const confirmedMeals = useMemo(
    () => displayedMeals.filter((m) => m.status !== 'pending_intake'),
    [displayedMeals]
  );
  const pendingMeals = useMemo(
    () => displayedMeals.filter((m) => m.status === 'pending_intake'),
    [displayedMeals]
  );

  // Compute actual confirmed intake from meals logged on the selected date
  const confirmedNutrients = useMemo(
    () => sumNutrientMaps(confirmedMeals),
    [confirmedMeals]
  );
  const totalCalories = confirmedNutrients.calories ?? 0;
  const totalSodium = confirmedNutrients.sodium_mg ?? 0;
  const totalCarbs = confirmedNutrients.carbs_g ?? 0;
  const totalProtein = confirmedNutrients.protein_g ?? 0;

  // Tracked optional nutrients (fat, sugar, ...): shown as bars like sodium/carbs/protein,
  // measured against the user's daily amount (limit or goal).
  const extraDailyNutrients = useMemo(
    () =>
      TRACKED_NUTRIENTS.filter((def) => !def.core && limits[def.key] && trackedNutrients.includes(def.key)).map((def) => ({
        def,
        guide: limits[def.key],
        label: language === 'th' ? def.labelTh : def.labelEn,
        unit: language === 'th' ? def.unitTh : def.unitEn,
        current: confirmedNutrients[def.key] ?? 0,
      })),
    [confirmedNutrients, language, trackedNutrients, limits]
  );

  // Pending estimated intake
  const pendingCalories = pendingMeals.reduce((sum, m) => sum + (m.estimated_calories || m.calories), 0);

  const calorieTarget = limits.calories.amount;
  const sodiumLimit = limits.sodium_mg.amount;
  const carbsLimit = limits.carbs_g.amount;
  const proteinTarget = limits.protein_g.amount;
  // Show who set the daily amounts: any doctor-set tracked nutrient means "Set by your doctor".
  const hasDoctorLimits = trackedNutrients.some((key) => limits[key]?.source === 'doctor');

  // Calorie ring metrics
  const calPercent = Math.min((totalCalories / calorieTarget) * 100, 100);
  const strokeDashoffset = 283 - (283 * calPercent) / 100;

  const handlePrevDay = () => {
    const prev = new Date(selectedDate);
    prev.setDate(prev.getDate() - 1);
    setSelectedDate(prev);
  };

  const handleNextDay = () => {
    const next = new Date(selectedDate);
    next.setDate(next.getDate() + 1);
    setSelectedDate(next);
  };

  const handleOpenStreak = () => {
    setIsStreakModalOpen(true);
    setMascotMood('celebrating');
    fireConfetti();
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-fadeIn">
      {/* Top Bar / Mascot Greeting, Language Switcher & Streak Chips */}
      <section className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-gradient-to-r from-emerald-50/80 via-sky-50/60 to-orange-50/60 rounded-[28px] border-2 border-emerald-100/90 p-5 sm:p-6 shadow-sm">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              setMascotMood(mascotMood === 'happy' ? 'chewing' : 'happy');
              fireConfetti({ particleCount: 15 });
            }}
            className="cursor-pointer transition-transform active:scale-95 shrink-0"
            title="Click Pal for a cute surprise!"
          >
            <Mascot expression={mascotMood} size="lg" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-stone-900 tracking-tight">
                {t.home.greetingPrefix} {profile?.display_name || 'Friend'}!
              </h1>
              <span className="text-xl">🥗</span>
            </div>
            <p className="text-xs sm:text-sm text-stone-600 mt-0.5">
              {t.home.palReady}
            </p>
          </div>
        </div>

        {/* Streak Chips */}
        <div className="flex items-center gap-2 self-stretch sm:self-auto justify-end flex-wrap">

          <Chip
            label={`${streakInfo?.currentStreak ?? profile?.streak_count ?? 0} ${t.home.streakPill}`}
            variant="peach"
            active
            icon={
              <Flame
                className={`w-4 h-4 ${
                  streakInfo?.isLoggedToday
                    ? 'text-orange-500 fill-orange-400 animate-pulse'
                    : 'text-amber-500 fill-amber-300'
                }`}
              />
            }
            onClick={handleOpenStreak}
            size="md"
          />
          <Chip
            label={`${t.home.levelPill} ${profile?.level ?? 1} • ${profile?.league ?? 'Bronze'}`}
            variant="butter"
            active
            icon={<Award className="w-4 h-4 text-amber-600" />}
            onClick={handleOpenStreak}
            size="md"
          />
        </div>
      </section>

      {/* New chat message from the patient's doctor */}
      {chatBanner && chatBanner.count > 0 && (
        <Link
          href="/chat"
          className="flex items-center gap-3 p-3.5 rounded-3xl bg-sky-50 border-2 border-sky-200 hover:bg-sky-100 transition-colors"
        >
          <div className="relative w-10 h-10 rounded-2xl bg-sky-500 text-white flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5" />
            <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center border-2 border-white">
              {chatBanner.count > 99 ? '99+' : chatBanner.count}
            </span>
          </div>
          <p className="flex-1 min-w-0 text-sm font-black text-sky-950">
            {(chatBanner.count === 1 ? t.chat.bannerOne : t.chat.bannerMany)
              .replace('{count}', String(chatBanner.count))
              .replace('{name}', chatBanner.name || t.chat.yourDoctor)}
          </p>
          <ChevronRight className="w-4 h-4 text-sky-700 shrink-0" />
        </Link>
      )}

      {/* Date Navigator Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white rounded-2xl border-2 border-stone-200/90 p-3 sm:px-4 shadow-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrevDay}
            className="p-2 rounded-xl hover:bg-stone-100 text-stone-600 transition-colors cursor-pointer"
            title="Previous Day"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="relative flex items-center gap-2 px-2 cursor-pointer group">
            <CalendarIcon className="w-4 h-4 text-emerald-600 group-hover:scale-110 transition-transform" />
            <span
              suppressHydrationWarning
              className="text-sm font-black text-stone-900 group-hover:text-emerald-700 transition-colors"
            >
              {dateLabel}
            </span>
            <span
              suppressHydrationWarning
              className="text-xs text-stone-400 hidden sm:inline"
            >
              ({formatDisplayDate(selectedDate, language)})
            </span>
            <input
              type="date"
              value={formatDateKey(selectedDate)}
              onChange={(e) => {
                if (e.target.value) {
                  const [y, m, d] = e.target.value.split('-').map(Number);
                  setSelectedDate(new Date(y, m - 1, d));
                }
              }}
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
              title="Click to select date from calendar"
            />
          </div>

          <button
            type="button"
            onClick={handleNextDay}
            className="p-2 rounded-xl hover:bg-stone-100 text-stone-600 transition-colors cursor-pointer"
            title="Next Day"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          {!isToday && (
            <button
              type="button"
              onClick={() => setSelectedDate(new Date())}
              className="text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-full transition-colors cursor-pointer"
            >
              {t.common.today}
            </button>
          )}

          <Link
            href="/next-meal"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-700 bg-stone-100 hover:bg-stone-200/80 px-3 py-1.5 rounded-full border border-stone-200 transition-colors"
          >
            <CalendarIcon className="w-3.5 h-3.5 text-emerald-600" />
            <span>{t.nav.nextMeal}</span>
          </Link>
        </div>
      </div>

      {/* Main Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left Column: Daily Intake & Rings */}
        <div className="lg:col-span-5 space-y-6">
          {/* Calorie Ring & Core Energy Card */}
          <Card variant="white" className="flex flex-col items-center text-center relative overflow-hidden">
            <div className="w-full flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-bold uppercase tracking-wider text-stone-600">
                  {t.home.energyBalanceTitle} ({dateLabel})
                </span>
              </div>
              <span className="text-xs font-bold text-emerald-700 bg-emerald-100/70 px-2.5 py-0.5 rounded-full border border-emerald-200">
                {displayedMeals.length > 0 ? (displayedMeals.length === 1 ? t.home.mealCountOne : t.home.mealCountMany).replace('{count}', String(displayedMeals.length)) : t.home.noMealsTitle}
              </span>
            </div>

            {/* Circular Progress Ring */}
            <div className="relative w-44 h-44 my-2 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  fill="transparent"
                  stroke="#F3F4F6"
                  strokeWidth="8"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  fill="transparent"
                  stroke="url(#calorieGradient)"
                  strokeWidth="8"
                  strokeDasharray="283"
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                  className="transition-all duration-1000 ease-out"
                />
                <defs>
                  <linearGradient id="calorieGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#34D399" />
                    <stop offset="100%" stopColor="#38BDF8" />
                  </linearGradient>
                </defs>
              </svg>

              {/* Inside Ring Numbers */}
              <div className="absolute inset-0 flex flex-col items-center justify-center select-none text-center px-4">
                <span className="text-3xl font-black text-stone-900 tracking-tight">
                  {totalCalories.toLocaleString()}
                </span>
                <span className="text-xs font-semibold text-stone-500">
                  {t.home.ofTarget} {calorieTarget.toLocaleString()} {t.common.calories}
                </span>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full mt-1 border border-emerald-200/60">
                  {Math.round(calPercent)}% {t.home.consumed}
                </span>
              </div>
            </div>

            {/* Saved meals only count once the user records how much they ate */}
            {pendingMeals.length > 0 && (
              <button
                type="button"
                onClick={() => goToMeal(pendingMeals[0].id, pendingMeals[0].logged_at)}
                className="w-full mt-3 flex items-center gap-3 p-3.5 rounded-2xl bg-amber-50 hover:bg-amber-100 border-2 border-amber-300 text-left transition-colors cursor-pointer"
              >
                <Clock className="w-6 h-6 text-amber-700 shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block text-base font-black text-amber-950">{t.home.waitingTitle}</span>
                  <span className="block text-sm text-amber-900">
                    {t.home.waitingDesc.replace('{calories}', pendingCalories.toLocaleString())}
                  </span>
                </span>
                <ChevronRight className="w-5 h-5 text-amber-700 shrink-0" />
              </button>
            )}

            {/* Mini Nutrient Indicator Bars */}
            <div className="w-full space-y-3.5 mt-4 pt-4 border-t border-stone-100 text-left">
              <p className="text-xs font-semibold text-stone-500">
                {hasDoctorLimits ? t.limits.sourceDoctor : t.limits.sourceGuideline}
              </p>
              {trackedNutrients.includes('sodium_mg') && (
                <ProgressBar
                  label={t.home.sodiumTitle}
                  current={totalSodium}
                  max={sodiumLimit}
                  unit="mg"
                  autoStatusColor
                />
              )}
              {trackedNutrients.includes('carbs_g') && (
                <ProgressBar
                  label={t.home.carbsTitle}
                  current={totalCarbs}
                  max={carbsLimit}
                  unit="g"
                  autoStatusColor
                />
              )}
              {trackedNutrients.includes('protein_g') && (
                <ProgressBar
                  label={t.home.proteinTitle}
                  current={totalProtein}
                  max={proteinTarget}
                  unit="g"
                  autoStatusColor={false}
                  color="softblue"
                />
              )}
              {extraDailyNutrients.map((n) => (
                <ProgressBar
                  key={n.def.key}
                  label={n.label}
                  current={n.current}
                  max={n.guide.amount}
                  unit={n.unit}
                  // Limits (fat, sugar, ...) warn as you approach them; goals (fiber, potassium) fill up like protein.
                  autoStatusColor={n.guide.kind === 'limit'}
                  color="green"
                />
              ))}
            </div>
          </Card>

          {/* Daily Tip Card & Water Tracker */}
          {/* <Card variant="butter" className="relative overflow-hidden">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-2xl bg-amber-200/70 border border-amber-300 flex items-center justify-center shrink-0 text-amber-900">
                <Lightbulb className="w-5 h-5 fill-amber-400 stroke-amber-800" />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-bold text-amber-950">{t.home.dailyTipTitle}</h4>
                <p className="text-xs sm:text-sm text-amber-900/90 mt-1 leading-relaxed">
                  {language === 'th'
                    ? 'การดื่มน้ำอุณหภูมิห้อง 1 แก้วก่อนอาหาร 15 นาที ช่วยกระตุ้นระบบย่อยอาหารและความอิ่มตามธรรมชาติ ทำให้ควบคุมสัดส่วนผัก 50% ได้ง่ายขึ้น!'
                    : 'Drinking a glass of room-temperature water 15 minutes before lunch triggers satiety mechanisms, helping you stick naturally to your 50% veggie target!'}
                </p>
                <div className="mt-3 flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-bold text-amber-800 flex items-center gap-1">
                    <Droplet className="w-3.5 h-3.5 text-sky-500 fill-sky-400" /> {waterGlasses} / 8 {t.home.glassesCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setWaterGlasses((prev) => Math.min(prev + 1, 12));
                      fireConfetti({ particleCount: 10 });
                    }}
                    className="text-xs font-bold bg-amber-200/80 hover:bg-amber-300/80 text-amber-950 px-2.5 py-1 rounded-full transition-colors cursor-pointer"
                  >
                    {t.home.addGlass}
                  </button>
                </div>
              </div>
            </div>
          </Card> */}

          {/* Quick Actions Card */}
          <Card variant="white" className="p-4 sm:p-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500 mb-3">
              {language === 'th' ? 'ทางลัดด่วน' : 'Quick Shortcuts'}
            </h4>
            <div className="grid grid-cols-2 gap-3">
              <Link
                href={`/?date=${formatDateKey(selectedDate)}`}
                className="flex items-center gap-3 p-3 rounded-2xl bg-emerald-50 border-2 border-emerald-200 text-emerald-950 font-bold text-xs sm:text-sm hover:bg-emerald-100 transition-colors"
              >
                <div className="w-8 h-8 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
                  <Camera className="w-4 h-4" />
                </div>
                <span>{t.nav.camera}</span>
              </Link>

              <Link
                href="/next-meal"
                className="flex items-center gap-3 p-3 rounded-2xl bg-sky-50 border-2 border-sky-200 text-sky-950 font-bold text-xs sm:text-sm hover:bg-sky-100 transition-colors"
              >
                <div className="w-8 h-8 rounded-xl bg-sky-500 text-white flex items-center justify-center shrink-0">
                  <Utensils className="w-4 h-4" />
                </div>
                <span>{t.nav.nextMeal}</span>
              </Link>
            </div>
          </Card>

          {/* My Summary Card */}
          <Link
            href="/login#summary"
            className="flex items-center gap-3 p-4 sm:p-5 rounded-3xl bg-white border-2 border-stone-200 hover:border-emerald-300 hover:bg-emerald-50/40 transition-colors"
          >
            <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-black text-stone-900">{t.summary.homeCardTitle}</p>
              <p className="text-xs text-stone-500">{t.summary.homeCardDesc}</p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 shrink-0">
              {t.summary.homeCardBtn}
              <ChevronRight className="w-4 h-4" />
            </span>
          </Link>
        </div>

        {/* Right Column: How You've Eaten Timeline */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between px-1">
            <div>
              <h2 className="text-lg sm:text-xl font-black text-stone-900 tracking-tight">
                {t.home.mealTimelineTitle} ({dateLabel})
              </h2>
              <p className="text-xs text-stone-500">
                {t.home.mealTimelineSubtitle}
              </p>
            </div>

            <Link
              href={`/?date=${formatDateKey(selectedDate)}`}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border-2 border-emerald-200/90 px-3 py-1.5 rounded-full hover:bg-emerald-100 transition-colors"
            >
              <PlusCircle className="w-4 h-4" /> {t.camera.logThisMeal}
            </Link>
          </div>

          {/* Meal Cards List or Empty State */}
          {displayedMeals.length > 0 ? (
            <div className="space-y-3.5">
              {displayedMeals.map((meal) => (
                <PortionCard
                  key={meal.id}
                  meal={meal}
                  onIntakeUpdated={(updated) => {
                    setMeals((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
                  }}
                  onDelete={async () => {
                    await DataLayer.deleteMeal(meal.id);
                    setMeals((prev) => prev.filter((m) => m.id !== meal.id));
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="bg-stone-50/80 rounded-2xl border-2 border-dashed border-stone-200 p-8 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-white border border-stone-200 flex items-center justify-center text-xl shadow-xs">
                🥗
              </div>
              <div>
                <h3 className="text-sm font-bold text-stone-800">
                  {t.home.noMealsTitle}
                </h3>
                <p className="text-xs text-stone-500 max-w-xs mx-auto mt-0.5">
                  {t.home.noMealsSubtitle}
                </p>
              </div>
              <div className="flex justify-center gap-2 pt-1">
                <Link
                  href={`/?date=${formatDateKey(selectedDate)}`}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 rounded-full shadow-sm transition-colors"
                >
                  <Camera className="w-3.5 h-3.5" /> {t.home.scanFirstMeal}
                </Link>
                <Link
                  href="/next-meal"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 px-3.5 py-2 rounded-full transition-colors"
                >
                  <Utensils className="w-3.5 h-3.5" /> {t.nav.nextMeal}
                </Link>
              </div>
            </div>
          )}

          {/* Next Meal Teaser Card */}
          <Card
            variant="mint"
            className="p-5 flex flex-col sm:flex-row items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white border-2 border-emerald-200 flex items-center justify-center text-2xl shadow-xs">
                🍽️
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  {t.home.mealIdea.replace('{meal}', t.camera.meals[getNextMainMeal()].toLowerCase())}
                </span>
                <h4 className="text-base font-bold text-emerald-950">
                  {t.nextMeal.title}
                </h4>
                <p className="text-xs text-emerald-800/90">
                  {t.nextMeal.subtitle}
                </p>
              </div>
            </div>

            <Link
              href="/next-meal"
              className="w-full sm:w-auto inline-flex items-center justify-center px-4 py-2.5 rounded-full bg-emerald-600 text-white font-bold text-xs sm:text-sm hover:bg-emerald-700 transition-colors shadow-sm"
            >
              {t.nextMeal.chooseThisMeal}
            </Link>
          </Card>
        </div>
      </div>

      {/* Duolingo Streak & Milestones Dialog */}
      <StreakModal
        isOpen={isStreakModalOpen}
        onClose={closeStreakModal}
        remindIntake={celebrateParam === 'true'}
        streakInfo={streakInfo}
        profile={profile}
        onProfileUpdate={(updated) => setProfile(updated)}
      />
    </div>
  );
}

function HomeLoading() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-3">
      <RefreshCw className="w-8 h-8 text-emerald-500 animate-spin" />
      <p className="text-sm font-semibold text-stone-500">{t.common.loading}</p>
    </div>
  );
}

export default function HomePage() {
  const router = useRouter();
  const [canEnter, setCanEnter] = useState(false);

  // Signed-out visitors log in first; new patients finish setup first
  useEffect(() => {
    let cancelled = false;
    DataLayer.getEntryStep().then((step) => {
      if (cancelled) return;
      if (step === 'login') router.replace('/login?next=/home');
      else if (step) router.replace(`/${step}`);
      else setCanEnter(true);
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (!canEnter) return <HomeLoading />;
  return (
    <Suspense fallback={<HomeLoading />}>
      <HomePageContent />
    </Suspense>
  );
}
