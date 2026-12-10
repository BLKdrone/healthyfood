'use client';

import React from 'react';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import type { Language } from '@/lib/i18n/types';
import { Globe } from 'lucide-react';

interface LanguageSwitcherProps {
  className?: string;
  compact?: boolean;
}

export function LanguageSwitcher({ className = '', compact = false }: LanguageSwitcherProps) {
  const { language, setLanguage, languages } = useTranslation();

  const handleToggle = (langCode: Language) => {
    if (language !== langCode) {
      setLanguage(langCode);
    }
  };

  return (
    <div
      role="group"
      aria-label="Language Selector"
      className={`inline-flex items-center p-1 rounded-full bg-white/90 backdrop-blur-sm border-2 border-stone-200/90 shadow-sm transition-all hover:border-emerald-300 ${className}`}
    >
      {!compact && (
        <div className="pl-2 pr-1 text-stone-400">
          <Globe className="w-3.5 h-3.5" />
        </div>
      )}
      <div className="flex items-center gap-0.5">
        {languages.map((opt) => {
          const isActive = language === opt.code;
          return (
            <button
              key={opt.code}
              type="button"
              onClick={() => handleToggle(opt.code)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
                isActive
                  ? 'bg-emerald-500 text-white shadow-sm scale-100'
                  : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100/80 active:scale-95'
              }`}
              title={opt.nativeName}
            >
              <span>{opt.flag}</span>
              <span>{opt.code.toUpperCase()}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
