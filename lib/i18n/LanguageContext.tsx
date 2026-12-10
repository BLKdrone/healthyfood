'use client';

import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import type { Language, LanguageOption, TranslationDictionary } from './types';
import { AVAILABLE_LANGUAGES } from './types';
import { enDictionary } from './dictionaries/en';
import { thDictionary } from './dictionaries/th';

const DICTIONARIES: Record<Language, TranslationDictionary> = {
  en: enDictionary,
  th: thDictionary,
};

const STORAGE_KEY = 'plate_pal_language';

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: TranslationDictionary;
  languages: LanguageOption[];
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>('en');

  // Load persisted language from localStorage on client mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(STORAGE_KEY) as Language;
        if (saved && (saved === 'en' || saved === 'th')) {
          setLanguageState(saved);
        } else {
          // Detect browser language
          const browserLang = navigator.language?.toLowerCase() || '';
          if (browserLang.startsWith('th')) {
            setLanguageState('th');
          }
        }
      } catch {
        // Ignore localStorage read errors
      }
    }
  }, []);

  const setLanguage = (newLang: Language) => {
    setLanguageState(newLang);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, newLang);
        window.dispatchEvent(new CustomEvent('plate_pal_language_changed', { detail: { language: newLang } }));
      } catch {
        // Ignore localStorage write errors
      }
    }
  };

  const t = useMemo(() => {
    return DICTIONARIES[language] || enDictionary;
  }, [language]);

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      t,
      languages: AVAILABLE_LANGUAGES,
    }),
    [language, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useTranslation() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useTranslation must be used within a LanguageProvider');
  }
  return context;
}
