'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Pill, Camera, Utensils, User, Stethoscope } from 'lucide-react';
import { motion } from 'framer-motion';
import { Mascot } from '../mascot/Mascot';
import { DataLayer, type StreakInfo } from '@/lib/data-layer';
import type { Profile } from '@/lib/mock-data';
import { useTranslation } from '@/lib/i18n/LanguageContext';

export function BottomNav() {
  const pathname = usePathname();
  const { t } = useTranslation();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [, setStreakInfo] = useState<StreakInfo | null>(null);

  useEffect(() => {
    async function load() {
      const p = await DataLayer.getProfile();
      const m = await DataLayer.getMeals();
      const s = DataLayer.calculateStreak(m, p);
      setProfile(p);
      setStreakInfo(s);
    }
    load();

    const handleProfileUpdate = () => {
      load();
    };
    window.addEventListener('plate_pal_profile_update', handleProfileUpdate);
    return () => {
      window.removeEventListener('plate_pal_profile_update', handleProfileUpdate);
    };
  }, [pathname]);

  const navItems = [
    // Doctors start on their patient list instead of Home
    profile?.role === 'doctor'
      ? { label: t.doctorPortal.navPatients, href: '/doctor', icon: Stethoscope, isProfile: false }
      : { label: t.nav.home.split(' ')[0] || 'Home', href: '/home', icon: Home, isProfile: false },
    // The food plan is for patients only
    ...(profile?.role === 'doctor'
      ? []
      : [{ label: t.nav.rx, href: '/prescription', icon: Pill, isProfile: false }]),
    // Center camera item handled specially
    { label: t.nav.nextMeal, href: '/next-meal', icon: Utensils, isProfile: false },
    {
      label: profile ? `${t.home.levelPill} ${profile.level}` : t.nav.profile,
      href: '/login',
      icon: User,
      isProfile: true,
    },
  ];

  return (
    <nav
      aria-label="Mobile Navigation"
      className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-white/95 backdrop-blur-md border-t-2 border-stone-200/90 shadow-[0_-8px_30px_rgba(0,0,0,0.06)] pb-safe"
    >
      <div className="relative flex items-center justify-around h-16 max-w-lg mx-auto px-3">
        {/* First 2 items */}
        {navItems.slice(0, 2).map((item) => {
          const isActive = pathname === item.href || (item.href === '/doctor' && pathname.startsWith('/doctor/'));
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex-1 flex flex-col items-center justify-center min-h-[48px] py-1 transition-colors select-none ${
                isActive ? 'text-emerald-600 font-bold' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <div className="relative">
                <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.5]' : 'stroke-2'}`} />
                {isActive && (
                  <motion.div
                    layoutId="bottom-nav-dot"
                    className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-emerald-500 rounded-full"
                  />
                )}
              </div>
              <span className="text-[11px] mt-1 text-center truncate max-w-[70px]">{item.label}</span>
            </Link>
          );
        })}

        {/* Camera item: looks like the other items (flat icon + label) */}
        {(() => {
          const isActive = pathname === '/' || pathname === '/camera';
          return (
            <Link
              href="/"
              aria-label="Magic Plate Camera"
              className={`flex-1 flex flex-col items-center justify-center min-h-[48px] py-1 transition-colors select-none ${
                isActive ? 'text-emerald-600 font-bold' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <div className="relative">
                <Camera className={`w-5 h-5 ${isActive ? 'stroke-[2.5]' : 'stroke-2'}`} />
                {isActive && (
                  <motion.div
                    layoutId="bottom-nav-dot"
                    className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-emerald-500 rounded-full"
                  />
                )}
              </div>
              <span className="text-[11px] mt-1">{t.nav.scan}</span>
            </Link>
          );
        })()}

        {/* Next 2 items */}
        {navItems.slice(2).map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex-1 flex flex-col items-center justify-center min-h-[48px] py-1 transition-colors select-none ${
                isActive ? 'text-emerald-600 font-bold' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <div className="relative flex items-center justify-center">
                {item.isProfile ? (
                  <div className="relative flex items-center justify-center">
                    <div
                      className={`w-7 h-7 rounded-xl flex items-center justify-center overflow-hidden transition-all ${
                        isActive
                          ? 'bg-emerald-100 border-2 border-emerald-500 shadow-xs scale-105'
                          : 'bg-stone-100 border border-stone-200'
                      }`}
                    >
                      <Mascot expression={profile?.avatar_mascot || 'happy'} size="sm" />
                    </div>
                  </div>
                ) : (
                  <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.5]' : 'stroke-2'}`} />
                )}
                {isActive && (
                  <motion.div
                    layoutId="bottom-nav-dot"
                    className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-emerald-500 rounded-full"
                  />
                )}
              </div>
              <span className="text-[11px] mt-1 text-center truncate max-w-[70px]">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
