'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Circle } from 'lucide-react';
import { HowToGuide } from '@/components/guide/HowToGuide';
import { Card } from '@/components/ui/Card';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { Mascot } from '@/components/mascot/Mascot';
import { DataLayer } from '@/lib/data-layer';
import { useTranslation } from '@/lib/i18n/LanguageContext';
import { TRACKED_NUTRIENTS, normalizeTrackedKeys, type UserPlan } from '@/lib/nutrition/nutrients';

const primaryButton =
  'flex-1 min-h-[52px] px-5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-lg font-bold disabled:opacity-60 cursor-pointer';

/** Setup for new patients, one question per screen: name, what to track, then Free or Subscription. */
export default function WelcomePage() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const [isReady, setIsReady] = useState(false);
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [trackedKeys, setTrackedKeys] = useState<string[]>(() => normalizeTrackedKeys(null));
  const [plan, setPlan] = useState<UserPlan>('free');
  const [isSaving, setIsSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [isRequested, setIsRequested] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  // Only for new patients: others go to login, or straight into the app
  useEffect(() => {
    let cancelled = false;
    DataLayer.getEntryStep().then((entry) => {
      if (cancelled) return;
      if (entry === 'welcome') setIsReady(true);
      else router.replace(entry === 'login' ? '/login' : '/');
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const toggleNutrient = (key: string) => {
    setTrackedKeys((prev) => normalizeTrackedKeys(prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    setIsSaving(true);
    setSaveFailed(false);
    const saved = await DataLayer.completeSetup({
      displayName: name.trim(),
      trackedNutrients: trackedKeys,
      requestedPlan: plan,
    });
    if (!saved) {
      setIsSaving(false);
      setSaveFailed(true);
    } else if (plan === 'subscription') {
      setIsRequested(true);
    } else {
      setShowGuide(true);
    }
  };

  if (!isReady) {
    return <div className="max-w-md mx-auto h-72 rounded-3xl bg-stone-100 animate-pulse" />;
  }

  if (showGuide) {
    return (
      <Card variant="white" className="max-w-md mx-auto p-5 sm:p-7">
        <HowToGuide onDone={() => router.replace('/')} doneLabel={t.welcome.start} />
      </Card>
    );
  }

  if (isRequested) {
    return (
      <Card variant="white" className="max-w-md mx-auto p-6 sm:p-8 space-y-4 text-center">
        <div className="flex justify-center">
          <Mascot expression="celebrating" size="lg" />
        </div>
        <h1 className="text-2xl font-black text-stone-900">{t.welcome.requestedTitle}</h1>
        <p className="text-base text-stone-700">{t.welcome.requestedDesc}</p>
        <button type="button" onClick={() => setShowGuide(true)} className={`w-full ${primaryButton}`}>
          {t.welcome.next}
        </button>
      </Card>
    );
  }

  const choiceClass = (isOn: boolean) =>
    `w-full flex items-center gap-3 min-h-[52px] p-3.5 rounded-2xl border-2 text-left cursor-pointer disabled:cursor-default ${
      isOn ? 'bg-emerald-50 border-emerald-600' : 'bg-white border-stone-300 hover:border-stone-400'
    }`;
  const choiceIcon = (isOn: boolean) =>
    isOn ? (
      <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0" />
    ) : (
      <Circle className="w-6 h-6 text-stone-400 shrink-0" />
    );

  return (
    <div className="max-w-md mx-auto space-y-4 animate-fadeIn">
      <div className="flex items-center justify-between gap-3">
        <p className="text-base font-bold text-stone-600">{t.welcome.step.replace('{step}', String(step))}</p>
        <LanguageSwitcher />
      </div>

      <Card variant="white" className="p-5 sm:p-7">
        <form onSubmit={handleSubmit} className="space-y-5">
          {step === 1 && (
            <>
              <h1 className="text-2xl font-black text-stone-900">{t.welcome.nameTitle}</h1>
              <div>
                <label htmlFor="setup-name" className="block text-base font-bold text-stone-800 mb-1">
                  {t.welcome.nameLabel}
                </label>
                <input
                  id="setup-name"
                  type="text"
                  required
                  pattern=".*\S.*"
                  maxLength={50}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[52px] px-4 rounded-2xl border-2 border-stone-300 text-lg text-stone-900 focus:outline-none focus:border-emerald-600"
                />
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <h1 className="text-2xl font-black text-stone-900">{t.welcome.trackTitle}</h1>
                <p className="text-base text-stone-600 mt-1">{t.welcome.trackDesc}</p>
              </div>
              <div className="space-y-2">
                {TRACKED_NUTRIENTS.map((def) => {
                  const isOn = trackedKeys.includes(def.key);
                  const isAlwaysOn = def.key === 'calories';
                  return (
                    <button
                      key={def.key}
                      type="button"
                      aria-pressed={isOn}
                      disabled={isAlwaysOn}
                      onClick={() => toggleNutrient(def.key)}
                      className={choiceClass(isOn)}
                    >
                      {choiceIcon(isOn)}
                      <span>
                        <span className="block text-base font-bold text-stone-900">
                          {language === 'th' ? def.labelTh : def.labelEn}
                        </span>
                        {isAlwaysOn && (
                          <span className="block text-sm text-stone-600">{t.login.trackedNutrientsAlwaysOn}</span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h1 className="text-2xl font-black text-stone-900">{t.welcome.planTitle}</h1>
              <div className="space-y-3">
                {(['free', 'subscription'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={plan === option}
                    onClick={() => setPlan(option)}
                    className={choiceClass(plan === option)}
                  >
                    {choiceIcon(plan === option)}
                    <span>
                      <span className="block text-lg font-black text-stone-900">
                        {option === 'free' ? t.welcome.freeTitle : t.welcome.subscriptionTitle}
                      </span>
                      <span className="block text-base text-stone-700">
                        {option === 'free' ? t.welcome.freeDesc : t.welcome.subscriptionDesc}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              {plan === 'subscription' && (
                <p className="text-base text-sky-950 bg-sky-50 border border-sky-200 rounded-2xl p-3">
                  {t.welcome.subscriptionNote}
                </p>
              )}
            </>
          )}

          {saveFailed && (
            <p role="alert" className="p-3 rounded-2xl bg-rose-50 text-rose-800 text-base font-semibold">
              {t.welcome.saveFailed}
            </p>
          )}

          <div className="flex gap-3">
            {step > 1 && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setStep(step - 1)}
                className="min-h-[52px] px-5 rounded-2xl bg-white border-2 border-stone-300 text-stone-800 text-lg font-bold cursor-pointer"
              >
                {t.welcome.back}
              </button>
            )}
            <button type="submit" disabled={isSaving} className={primaryButton}>
              {isSaving ? t.common.loading : step < 3 ? t.welcome.next : t.welcome.finish}
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}
