'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Card } from '@/components/ui/Card';
import { Mascot, type MascotExpression } from '@/components/mascot/Mascot';
import { StreakModal } from '@/components/streak/StreakModal';
import { fireConfetti } from '@/components/effects/Confetti';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { DataLayer, type StreakInfo } from '@/lib/data-layer';
import type { Profile, Meal, LinkedDoctor } from '@/lib/mock-data';
import { login, signup, logout } from './actions';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { TRACKED_NUTRIENTS, normalizeTrackedKeys } from '@/lib/nutrition/nutrients';
import { useNutrientLimits } from '@/lib/nutrition/useNutrientLimits';
import { NutritionSummary } from '@/components/summary/NutritionSummary';
import {
  Lock,
  CheckCircle,
  AlertCircle,
  LogOut,
  Flame,
  Award,
  Snowflake,
  User,
  Edit3,
  ShieldCheck,
  Trophy,
  Star,
  Zap,
  Activity,
  MessageCircle,
} from 'lucide-react';

const MASCOT_AVATARS: { id: MascotExpression; label: string; emoji: string }[] = [
  { id: 'happy', label: 'Happy Pal', emoji: '🥗' },
  { id: 'chewing', label: 'Chewing Pal', emoji: '🥪' },
  { id: 'celebrating', label: 'Party Pal', emoji: '🎉' },
  { id: 'thinking', label: 'Smart Pal', emoji: '💡' },
];

export default function LoginPage() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const [isConfigured, setIsConfigured] = useState<boolean>(false);
  // null = still checking
  const [isSignedIn, setIsSignedIn] = useState<boolean | null>(null);
  const [, setIsLoading] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [streakInfo, setStreakInfo] = useState<StreakInfo | null>(null);
  const [isStreakModalOpen, setIsStreakModalOpen] = useState(false);

  // Profile edit state
  const [isEditingName, setIsEditingName] = useState(false);
  const [editName, setEditName] = useState('');
  const [newGuestName, setNewGuestName] = useState('');

  useEffect(() => {
    setIsConfigured(isSupabaseConfigured());
    loadAccountData();
  }, []);

  async function loadAccountData() {
    const signedIn = await DataLayer.isSignedIn();
    const p = await DataLayer.getProfile();
    const m = await DataLayer.getMeals();
    const s = DataLayer.calculateStreak(m, p);
    setProfile(p);
    setMeals(m);
    setStreakInfo(s);
    setEditName(p.display_name);
    setIsSignedIn(signedIn);
  }

  const handleSaveName = async () => {
    if (!editName.trim() || !profile) return;
    const updated = await DataLayer.updateProfile({ display_name: editName.trim() });
    setProfile(updated);
    setIsEditingName(false);
    fireConfetti({ particleCount: 15 });
  };

  const trackedKeys = normalizeTrackedKeys(profile?.tracked_nutrients);
  // Read-only: free plan = general guideline, subscription = doctor-set where available
  const limits = useNutrientLimits();
  const isSubscription = profile?.plan === 'subscription';

  const handleToggleNutrient = async (key: string) => {
    if (!profile || key === 'calories') return;
    const next = trackedKeys.includes(key)
      ? trackedKeys.filter((k) => k !== key)
      : [...trackedKeys, key];
    const updated = await DataLayer.updateProfile({ tracked_nutrients: normalizeTrackedKeys(next) });
    setProfile(updated);
  };

  const handleSelectAvatarMascot = async (mascot: MascotExpression) => {
    if (!profile) return;
    const updated = await DataLayer.updateProfile({ avatar_mascot: mascot });
    setProfile(updated);
  };

  const handleEquipFreeze = async () => {
    if (!profile || profile.streak_freezes >= 2) return;
    const updated = await DataLayer.updateProfile({
      streak_freezes: Math.min(2, profile.streak_freezes + 1),
    });
    setProfile(updated);
    fireConfetti();
  };

  const handleSwitchProfile = async (profileId: string) => {
    setIsLoading(true);
    const switched = await DataLayer.switchProfile(profileId);
    setProfile(switched);
    setEditName(switched.display_name);
    const m = await DataLayer.getMeals();
    const s = DataLayer.calculateStreak(m, switched);
    setStreakInfo(s);
    setIsLoading(false);
    fireConfetti({ particleCount: 30 });
  };

  const handleCreateGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGuestName.trim()) return;
    const created = await DataLayer.loginLocal(newGuestName.trim());
    setProfile(created);
    setNewGuestName('');
    const m = await DataLayer.getMeals();
    const s = DataLayer.calculateStreak(m, created);
    setStreakInfo(s);
    fireConfetti();
  };

  const handleLogout = async () => {
    await DataLayer.logout();
    if (isConfigured) {
      await logout();
    }
    // Back to the top, where the login form now is
    window.scrollTo({ top: 0 });
    await loadAccountData();
  };

  const xpProgress = profile ? ((profile.xp % 250) / 250) * 100 : 0;
  const demoProfiles = DataLayer.getDemoProfiles();

  const getBadgeTitle = (badgeId: string, fallback: string) => {
    if (language !== 'th') return fallback;
    const map: Record<string, string> = {
      'b-first-plate': 'จานแรกเริ่มต้น',
      'b-veg-champ': 'แชมป์ผัก 50%',
      'b-sodium-hero': 'ฮีโร่คุมโซเดียม',
      'b-3day-streak': 'สตรีค 3 วันติด',
      'b-water-master': 'เซียนดื่มน้ำ',
      'b-early-bird': 'มื้อเช้าสุขภาพดี',
    };
    return map[badgeId] || fallback;
  };

  const getBadgeDesc = (badgeId: string, fallback: string) => {
    if (language !== 'th') return fallback;
    const map: Record<string, string> = {
      'b-first-plate': 'สแกนจานอาหารมื้อแรกผ่านกล้อง Magic Plate',
      'b-veg-champ': 'จัดสัดส่วนผักได้ตามเป้า 50% ต่อเนื่อง 3 มื้อ',
      'b-sodium-hero': 'คุมโซเดียมรวมประจำวันไม่เกิน 1,800 มก.',
      'b-3day-streak': 'บันทึกมื้ออาหารต่อเนื่องครบ 3 วัน',
      'b-water-master': 'ดื่มน้ำครบ 8 แก้วในหนึ่งวัน',
      'b-early-bird': 'บันทึกอาหารเช้าก่อน 9:00 น.',
    };
    return map[badgeId] || fallback;
  };

  if (isSignedIn === null) {
    return (
      <div className="max-w-xl mx-auto space-y-4 py-4">
        <div className="h-12 rounded-2xl bg-stone-100 animate-pulse" />
        <div className="h-72 rounded-3xl bg-stone-100 animate-pulse" />
      </div>
    );
  }

  if (isConfigured && !isSignedIn) {
    return <AuthForm onSignedIn={(path) => router.replace(path)} />;
  }

  return (
    <div className="max-w-xl mx-auto space-y-6 animate-fadeIn py-2 sm:py-4">
      {/* Language Switcher bar in profile page */}
      <div className="flex items-center justify-between bg-white rounded-2xl border-2 border-stone-200/90 p-3 px-4 shadow-xs">
        <span className="text-xs font-bold text-stone-700">
          {language === 'th' ? 'เปลี่ยนภาษาของเว็บไซต์' : 'Select Website Language'}
        </span>
        <LanguageSwitcher />
      </div>

      {/* Header Profile Card */}
      {profile && (
        <Card variant="white" className="p-5 sm:p-6 relative overflow-hidden border-2 border-stone-200/90 shadow-sm">
          {/* Header row: Avatar, Name, League */}
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 text-center sm:text-left">
            <div className="relative group">
              <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-emerald-100 to-amber-100 border-2 border-emerald-300 flex items-center justify-center shadow-inner overflow-hidden p-1.5">
                <Mascot expression={profile.avatar_mascot || 'happy'} size="md" />
              </div>
              <span className="absolute -bottom-1 -right-1 text-base bg-white rounded-full p-0.5 shadow-xs border border-stone-200">
                ⭐
              </span>
            </div>

            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
                {isEditingName ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="px-3 py-1 rounded-xl border-2 border-emerald-500 text-sm font-bold text-stone-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSaveName}
                      className="px-3 py-1 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                    >
                      {t.common.save}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingName(false)}
                      className="px-2 py-1 text-xs text-stone-500 hover:text-stone-700 cursor-pointer"
                    >
                      {t.common.cancel}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-center sm:justify-start gap-2">
                    <h2 className="text-xl sm:text-2xl font-black text-stone-900 tracking-tight">
                      {profile.display_name}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setIsEditingName(true)}
                      className="p-1 rounded-lg hover:bg-stone-100 text-stone-400 hover:text-stone-700 transition-colors cursor-pointer"
                      title={t.login.editName}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-black border border-amber-300 self-center sm:self-auto">
                  <Trophy className="w-3 h-3 text-amber-600" />
                  <span>{profile.league} {t.login.league}</span>
                </div>
              </div>

              <p className="text-xs text-stone-500">
                {profile.email} • {profile.joined_date}
              </p>

              {/* Avatar Mascot Selector */}
              <div className="pt-2 flex items-center justify-center sm:justify-start gap-1.5">
                <span className="text-[10px] font-bold uppercase text-stone-400 mr-1">
                  {t.login.avatarLabel}:
                </span>
                {MASCOT_AVATARS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectAvatarMascot(m.id)}
                    className={`px-2 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      profile.avatar_mascot === m.id
                        ? 'bg-emerald-100 text-emerald-900 border-2 border-emerald-400 scale-105 shadow-xs'
                        : 'bg-stone-100 text-stone-600 hover:bg-stone-200/80 border border-stone-200'
                    }`}
                    title={m.label}
                  >
                    <span>{m.emoji}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Stats Grid (Streak, XP, Level, Freeze) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-5 pt-4 border-t border-stone-100">
            {/* Streak Card */}
            <button
              type="button"
              onClick={() => {
                setIsStreakModalOpen(true);
                fireConfetti({ particleCount: 20 });
              }}
              // flex-col + justify-start: top-aligned like the other cards (buttons center their content by default)
              className="p-3 rounded-2xl bg-orange-50/80 border-2 border-orange-200 text-left hover:bg-orange-100/70 transition-all cursor-pointer group flex flex-col justify-start"
            >
              <span className="text-[11px] font-bold uppercase text-orange-600 flex items-center gap-1 mb-1">
                <Flame className="w-3.5 h-3.5 fill-orange-400 text-orange-600 group-hover:scale-110 transition-transform" />
                {t.login.streak}
              </span>
              <div className="text-xl font-black text-orange-950">
                {streakInfo?.currentStreak ?? profile.streak_count} <span className="text-xs font-bold text-orange-700">{t.common.days}</span>
              </div>
              {streakInfo && (
                <span className="mt-1 text-[11px] font-bold text-orange-700">
                  {streakInfo.isLoggedToday ? t.login.streakActive : t.login.streakPending}
                </span>
              )}
            </button>

            {/* XP & Level Card */}
            <div className="p-3 rounded-2xl bg-amber-50/80 border-2 border-amber-200 text-left">
              <span className="text-[11px] font-bold uppercase text-amber-700 flex items-center gap-1 mb-1">
                <Zap className="w-3.5 h-3.5 fill-amber-400 text-amber-600" />
                {t.login.totalXp}
              </span>
              <div className="text-xl font-black text-amber-950">
                {profile.xp} <span className="text-xs font-bold text-amber-700">XP</span>
              </div>
              <div className="w-full h-1.5 bg-amber-200 rounded-full mt-1.5 overflow-hidden">
                <div
                  className="h-full bg-amber-500 rounded-full"
                  style={{ width: `${xpProgress}%` }}
                />
              </div>
            </div>

            {/* Level Tier Card */}
            <div className="p-3 rounded-2xl bg-emerald-50/80 border-2 border-emerald-200 text-left">
              <span className="text-[11px] font-bold uppercase text-emerald-700 flex items-center gap-1 mb-1">
                <Award className="w-3.5 h-3.5 text-emerald-600" />
                {t.login.level}
              </span>
              <div className="text-base font-black text-emerald-950 truncate">
                Lv. {profile.level}
              </div>
              <span className="text-[11px] font-semibold text-emerald-800 line-clamp-1">
                {profile.level_name}
              </span>
            </div>

            {/* Streak Freeze Card */}
            <div className="p-3 rounded-2xl bg-sky-50/80 border-2 border-sky-200 text-left flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase text-sky-700 flex items-center gap-1 mb-1">
                  <Snowflake className="w-3.5 h-3.5 text-sky-600" />
                  {t.login.freezeStreak}
                </span>
                <div className="text-base font-black text-sky-950">
                  {profile.streak_freezes} / 2
                </div>
              </div>
              {profile.streak_freezes < 2 ? (
                <button
                  type="button"
                  onClick={handleEquipFreeze}
                  className="text-[10px] font-extrabold text-white bg-sky-500 hover:bg-sky-600 px-2 py-0.5 rounded-full transition-all text-center mt-1 cursor-pointer"
                >
                  {t.login.useFreeze}
                </button>
              ) : (
                <span className="text-[10px] font-bold text-sky-700 mt-1 flex items-center gap-0.5">
                  <ShieldCheck className="w-3 h-3" /> {t.login.freezeActive}
                </span>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* My summary: overall view of my own meals (last 7 / 30 days).
          id="summary" lets the Home card link straight here (/login#summary). */}
      <section id="summary" className="scroll-mt-6">
        {profile && (
          <NutritionSummary
            meals={meals}
            limits={limits}
            trackedKeys={trackedKeys}
            title={t.summary.title}
          />
        )}
      </section>

      {/* Achievements / Badges Shelf */}
      {profile && (
        <Card variant="white" className="p-5 border-2 border-stone-200/90 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
              <h3 className="text-sm font-bold uppercase tracking-wider text-stone-700">
                {t.streakModal.badgesTitle}
              </h3>
            </div>
            <span className="text-xs font-bold text-stone-500">
              {profile.badges.filter((b) => b.unlocked).length} / {profile.badges.length}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {profile.badges.map((badge) => (
              <div
                key={badge.id}
                className={`p-3 rounded-2xl border-2 transition-all flex flex-col items-center text-center ${
                  badge.unlocked
                    ? 'bg-gradient-to-b from-amber-50/80 to-stone-50 border-amber-300 shadow-xs'
                    : 'bg-stone-50/60 border-stone-200 opacity-60'
                }`}
              >
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center text-xl mb-1.5 shadow-xs ${
                    badge.unlocked ? 'bg-amber-100 border border-amber-300' : 'bg-stone-200 text-stone-400'
                  }`}
                >
                  {badge.unlocked ? badge.icon : '🔒'}
                </div>
                <h4 className="text-xs font-bold text-stone-900 line-clamp-1">{getBadgeTitle(badge.id, badge.title)}</h4>
                <p className="text-[10px] text-stone-500 line-clamp-2 mt-0.5 leading-tight">
                  {getBadgeDesc(badge.id, badge.description)}
                </p>
                {badge.unlocked && (
                  <span className="text-[9px] font-black text-emerald-700 uppercase mt-1 bg-emerald-50 px-1.5 py-0.2 rounded-full border border-emerald-200">
                    Earned ✓
                  </span>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Nutrients I track: choose which nutrients appear across the app */}
      {profile && (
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
                  disabled={isLocked}
                  aria-pressed={isOn}
                  onClick={() => handleToggleNutrient(def.key)}
                  title={isLocked ? t.login.trackedNutrientsAlwaysOn : undefined}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full border-2 text-xs font-bold transition-colors ${
                    isOn ? def.badgeClass : 'bg-white text-stone-400 border-stone-200 hover:border-stone-300'
                  } ${isLocked ? 'cursor-default' : 'cursor-pointer'}`}
                >
                  {isOn ? <CheckCircle className="w-3.5 h-3.5" /> : <span className="w-3.5 h-3.5 rounded-full border-2 border-stone-300" />}
                  {label}
                  {isLocked && <Lock className="w-3 h-3 opacity-60" />}
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* Doctors: your code to share. Patients: link to your doctor. */}
      {profile && <DoctorLinkCard profile={profile} />}

      {/* My daily limits (read-only) + plan badge */}
      {profile && (
        <Card variant="white" className="p-5 border-2 border-stone-200/90 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-bold uppercase tracking-wider text-stone-700">
                {t.limits.title}
              </h3>
            </div>
            <span
              className={`text-[11px] font-black px-2.5 py-0.5 rounded-full border ${
                isSubscription
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                  : 'bg-stone-100 text-stone-600 border-stone-300'
              }`}
            >
              {isSubscription ? t.limits.planSubscription : t.limits.planFree}
            </span>
          </div>
          <p className="text-xs text-stone-500 mb-3">
            {isSubscription ? t.limits.descSubscription : t.limits.descFree}
          </p>
          <ul className="divide-y divide-stone-100">
            {TRACKED_NUTRIENTS.filter((def) => trackedKeys.includes(def.key) && limits[def.key]).map((def) => {
              const limit = limits[def.key];
              const unit = language === 'th' ? def.unitTh : def.unitEn;
              return (
                <li key={def.key} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <span className={`font-bold px-2 py-0.5 rounded-lg border ${def.badgeClass}`}>
                    {language === 'th' ? def.labelTh : def.labelEn}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="font-black text-stone-900">
                      {limit.kind === 'limit' ? t.limits.max : t.limits.goal} {limit.amount.toLocaleString()} {unit}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border ${
                        limit.source === 'doctor'
                          ? 'bg-sky-50 text-sky-800 border-sky-200'
                          : 'bg-stone-50 text-stone-500 border-stone-200'
                      }`}
                    >
                      {limit.source === 'doctor' ? t.limits.tagDoctor : t.limits.tagGuideline}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {/* Switch Demo Account / Local Profiles */}
      {/* <Card variant="white" className="p-5 border-2 border-stone-200/90 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-stone-700">
              {t.login.switchDemoProfile}
            </h3>
          </div>
          <span className="text-xs text-stone-400">One-click testing</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {demoProfiles.map((dp) => {
            const isCurrent = profile?.id === dp.id;
            return (
              <button
                key={dp.id}
                type="button"
                onClick={() => handleSwitchProfile(dp.id)}
                className={`p-3 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                  isCurrent
                    ? 'border-emerald-500 bg-emerald-50 shadow-sm'
                    : 'border-stone-200 bg-stone-50/80 hover:bg-stone-100'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-stone-900 truncate">
                    {dp.display_name}
                  </span>
                  {isCurrent && (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.2 rounded-full">
                      Active
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-stone-500 flex items-center gap-2">
                  <span>🔥 {dp.streak_count}d</span>
                  <span>⚡ {dp.xp} XP</span>
                  <span>Lv.{dp.level}</span>
                </div>
              </button>
            );
          })}
        </div>

      // Custom guest name form
        <form onSubmit={handleCreateGuest} className="mt-4 pt-3 border-t border-stone-100 flex gap-2">
          <input
            type="text"
            placeholder={language === 'th' ? 'สร้างชื่อโปรไฟล์ใหม่...' : 'Create custom profile name...'}
            value={newGuestName}
            onChange={(e) => setNewGuestName(e.target.value)}
            className="flex-1 px-3 py-2 text-xs rounded-xl border border-stone-200 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            className="px-3 py-2 rounded-xl bg-stone-900 text-white font-bold text-xs hover:bg-stone-800 transition-colors cursor-pointer"
          >
            {t.common.confirm}
          </button>
        </form>
      </Card> */}

      {/* Local demo mode: no accounts, everything stays in this browser */}
      {!isConfigured && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">{t.login.guestModeTitle}</p>
            <p>{t.login.guestModeDesc}</p>
          </div>
        </div>
      )}

      {/* Logout Action Button */}
      <div className="pt-2 flex justify-center">
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold text-stone-500 hover:text-rose-700 hover:bg-rose-50 border border-stone-200 hover:border-rose-200 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" /> {t.login.signOutBtn}
        </button>
      </div>

      {/* Reusable Streak Celebration Modal */}
      <StreakModal
        isOpen={isStreakModalOpen}
        onClose={() => setIsStreakModalOpen(false)}
        streakInfo={streakInfo}
        profile={profile}
        onProfileUpdate={(updated) => setProfile(updated)}
      />
    </div>
  );
}

/** Email and password form: the only thing signed-out visitors see on this page. */
function AuthForm({ onSignedIn }: { onSignedIn: (path: string) => void }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const next = new URLSearchParams(window.location.search).get('next');
    setIsBusy(true);
    setMessage(null);
    try {
      const result = mode === 'login' ? await login(formData, next) : await signup(formData);
      if (result.status === 'signed_in') {
        onSignedIn(result.path);
        return; // Keep the button disabled while the next page opens
      }
      if (result.status === 'check_email') {
        setMode('login');
        setMessage({ text: t.auth.checkEmail, isError: false });
      } else {
        setMessage({ text: t.auth[result.error], isError: true });
      }
    } catch {
      setMessage({ text: t.auth.generic, isError: true });
    }
    setIsBusy(false);
  };

  const inputClass =
    'w-full min-h-[52px] px-4 rounded-2xl border-2 border-stone-300 bg-white text-base text-stone-900 focus:outline-none focus:border-emerald-600';

  return (
    <div className="max-w-md mx-auto space-y-5 animate-fadeIn py-2 sm:py-4">
      <div className="flex justify-end">
        <LanguageSwitcher />
      </div>

      <Card variant="white" className="p-5 sm:p-7 space-y-5">
        <div className="text-center space-y-1">
          <div className="flex justify-center">
            <Mascot expression="happy" size="md" />
          </div>
          <h1 className="text-2xl font-black text-stone-900">
            {mode === 'login' ? t.auth.signInTitle : t.auth.signUpTitle}
          </h1>
          <p className="text-base text-stone-600">{mode === 'login' ? t.auth.signInDesc : t.auth.signUpDesc}</p>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-stone-100">
          {(['login', 'signup'] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={mode === option}
              onClick={() => {
                setMode(option);
                setMessage(null);
              }}
              className={`min-h-[48px] rounded-xl text-base font-bold cursor-pointer ${
                mode === option ? 'bg-white text-emerald-800 shadow-sm' : 'text-stone-600'
              }`}
            >
              {option === 'login' ? t.auth.signInTab : t.auth.signUpTab}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="auth-email" className="block text-base font-bold text-stone-800 mb-1">
              {t.login.emailLabel}
            </label>
            <input id="auth-email" type="email" name="email" required autoComplete="email" className={inputClass} />
          </div>
          <div>
            <label htmlFor="auth-password" className="block text-base font-bold text-stone-800 mb-1">
              {t.login.passwordLabel}
            </label>
            <input
              id="auth-password"
              type={showPassword ? 'text' : 'password'}
              name="password"
              required
              minLength={mode === 'signup' ? 6 : undefined}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              className={inputClass}
            />
            {mode === 'signup' && <p className="text-sm text-stone-600 mt-1">{t.auth.passwordHint}</p>}
            <label className="mt-1 inline-flex items-center gap-2 min-h-[44px] text-base text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showPassword}
                onChange={(e) => setShowPassword(e.target.checked)}
                className="w-5 h-5 accent-emerald-700"
              />
              {t.auth.showPassword}
            </label>
          </div>

          {message && (
            <p
              role="alert"
              className={`p-3 rounded-2xl text-base font-semibold ${
                message.isError ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-900'
              }`}
            >
              {message.text}
            </p>
          )}

          <button
            type="submit"
            disabled={isBusy}
            className="w-full min-h-[52px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-lg font-bold disabled:opacity-60 cursor-pointer"
          >
            {isBusy ? t.common.loading : mode === 'login' ? t.auth.signInTitle : t.auth.signUpTitle}
          </button>
        </form>
      </Card>
    </div>
  );
}

/**
 * Doctor accounts see the code patients use to link to them.
 * Patients (subscription plan) type a doctor's code, see the doctor's name and what will be shared,
 * then confirm. They can disconnect at any time.
 */
function DoctorLinkCard({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const [isSignedIn, setIsSignedIn] = useState<boolean | null>(null);
  const [myDoctor, setMyDoctor] = useState<LinkedDoctor | null>(null);
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [isChanging, setIsChanging] = useState(false);
  const [isConfirmingDisconnect, setIsConfirmingDisconnect] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([DataLayer.isSignedIn(), DataLayer.getMyDoctor()]).then(([signedIn, doctor]) => {
      if (cancelled) return;
      setIsSignedIn(signedIn);
      setMyDoctor(doctor);
    });
    return () => {
      cancelled = true;
    };
  }, [profile.id]);

  const resetForm = () => {
    setCode('');
    setPreview(null);
    setIsChanging(false);
  };

  const handleFind = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setIsBusy(true);
    setMessage(null);
    const name = await DataLayer.previewDoctor(code);
    setIsBusy(false);
    if (name) {
      setPreview(name);
    } else {
      setMessage({ text: t.doctor.notFound, isError: true });
    }
  };

  const handleConfirm = async () => {
    setIsBusy(true);
    setMessage(null);
    const result = await DataLayer.linkDoctor(code);
    if ('error' in result) {
      const errorText: Record<string, string> = {
        not_signed_in: t.doctor.signInRequired,
        subscription_required: t.doctor.subscriptionRequired,
        doctor_not_found: t.doctor.notFound,
        cannot_link_self: t.doctor.cannotLinkSelf,
        unknown: t.doctor.errorGeneric,
      };
      setMessage({ text: errorText[result.error], isError: true });
    } else {
      setMyDoctor(await DataLayer.getMyDoctor());
      resetForm();
      setMessage({ text: `${t.doctor.linkedSuccess} ${result.doctorName}`, isError: false });
      fireConfetti({ particleCount: 25 });
    }
    setIsBusy(false);
  };

  const handleDisconnect = async () => {
    setIsBusy(true);
    const ok = await DataLayer.unlinkDoctor();
    setIsBusy(false);
    setIsConfirmingDisconnect(false);
    if (ok) {
      setMyDoctor(null);
      setMessage({ text: t.doctor.disconnected, isError: false });
    } else {
      setMessage({ text: t.doctor.errorGeneric, isError: true });
    }
  };

  const handleCopy = async () => {
    if (!profile.doctor_code) return;
    try {
      await navigator.clipboard.writeText(profile.doctor_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard not available: the code is still visible to copy by hand.
    }
  };

  // Doctors: show their code
  if (profile.role === 'doctor') {
    return (
      <Card variant="white" className="p-5 border-2 border-sky-200 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          <ShieldCheck className="w-4 h-4 text-sky-600" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-stone-700">{t.doctor.codeTitle}</h3>
        </div>
        <p className="text-xs text-stone-500 mb-3">{t.doctor.codeDesc}</p>
        <div className="flex items-center gap-3">
          <span className="text-2xl font-black tracking-widest text-sky-900 bg-sky-50 border-2 border-sky-200 rounded-2xl px-4 py-2">
            {profile.doctor_code ?? '—'}
          </span>
          {profile.doctor_code && (
            <button
              type="button"
              onClick={handleCopy}
              className="text-xs font-bold text-sky-800 bg-white hover:bg-sky-50 border border-sky-200 px-3 py-1.5 rounded-xl cursor-pointer"
            >
              {copied ? t.doctor.copied : t.doctor.copyBtn}
            </button>
          )}
        </div>
      </Card>
    );
  }

  const isSubscription = profile.plan === 'subscription';
  const showForm = isSignedIn && isSubscription && (!myDoctor || isChanging);

  return (
    // id="my-doctor": the chat's ⋮ menu links here (/login#my-doctor)
    <Card id="my-doctor" variant="white" className="p-5 border-2 border-stone-200/90 shadow-sm scroll-mt-6">
      <div className="flex items-center gap-2 mb-1">
        <User className="w-4 h-4 text-sky-600" />
        <h3 className="text-sm font-bold uppercase tracking-wider text-stone-700">{t.doctor.myDoctorTitle}</h3>
      </div>

      {isSignedIn === null ? (
        <div className="h-10 rounded-xl bg-stone-100 animate-pulse" />
      ) : !isSignedIn ? (
        <p className="text-xs text-stone-500">{t.doctor.signInRequired}</p>
      ) : (
        <>
          {/* Currently linked doctor */}
          {myDoctor && !isChanging && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 bg-sky-50 border border-sky-200 rounded-2xl p-3">
              <div>
                <p className="text-sm font-black text-sky-950">{myDoctor.name}</p>
                <p className="text-[11px] text-sky-800">
                  {t.doctor.linkedSince} {new Date(myDoctor.linkedAt).toLocaleDateString()}
                </p>
              </div>
              {isConfirmingDisconnect ? (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-rose-700">{t.doctor.disconnectConfirm}</span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleDisconnect}
                    className="text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 px-3 py-1.5 rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    {t.doctor.disconnectBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsConfirmingDisconnect(false)}
                    className="text-xs font-bold text-stone-600 bg-white border border-stone-200 px-3 py-1.5 rounded-xl cursor-pointer"
                  >
                    {t.doctor.cancelBtn}
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {isSubscription && (
                    <Link
                      href="/chat"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 rounded-xl"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> {t.chat.withDoctor}
                    </Link>
                  )}
                  {isSubscription && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsChanging(true);
                        setMessage(null);
                      }}
                      className="text-xs font-bold text-sky-800 bg-white hover:bg-sky-100 border border-sky-200 px-3 py-1.5 rounded-xl cursor-pointer"
                    >
                      {t.doctor.changeDoctorBtn}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsConfirmingDisconnect(true)}
                    className="text-xs font-bold text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl cursor-pointer"
                  >
                    {t.doctor.disconnectBtn}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Free plan: linking needs a subscription */}
          {!isSubscription && !myDoctor && (
            <p className="mt-1 text-xs text-stone-500">{t.doctor.subscriptionRequired}</p>
          )}

          {/* Enter code -> preview doctor -> confirm */}
          {showForm && (
            <div className="mt-2">
              <p className="text-xs text-stone-500 mb-2">{t.doctor.myDoctorDesc}</p>
              {!preview ? (
                <form onSubmit={handleFind} className="flex gap-2">
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder={t.doctor.codePlaceholder}
                    maxLength={12}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border-2 border-stone-200 text-sm font-bold tracking-widest uppercase focus:border-sky-400 outline-none"
                  />
                  <button
                    type="submit"
                    disabled={isBusy || !code.trim()}
                    className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black cursor-pointer disabled:opacity-50"
                  >
                    {t.doctor.findBtn}
                  </button>
                  {isChanging && (
                    <button
                      type="button"
                      onClick={resetForm}
                      className="px-3 py-2 rounded-xl bg-white border border-stone-200 text-stone-600 text-xs font-bold cursor-pointer"
                    >
                      {t.doctor.cancelBtn}
                    </button>
                  )}
                </form>
              ) : (
                <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-3 space-y-2">
                  <p className="text-sm text-amber-950">
                    <span className="font-black">{preview}</span> {t.doctor.consent}
                  </p>
                  {myDoctor && <p className="text-[11px] font-bold text-amber-800">{t.doctor.replaceWarning}</p>}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleConfirm}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-50"
                    >
                      {t.doctor.confirmBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreview(null)}
                      className="px-4 py-2 rounded-xl bg-white border border-stone-200 text-stone-600 text-xs font-bold cursor-pointer"
                    >
                      {t.doctor.cancelBtn}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {message && (
        <p className={`mt-2 text-xs font-bold ${message.isError ? 'text-rose-700' : 'text-emerald-700'}`}>
          {message.text}
        </p>
      )}
    </Card>
  );
}
