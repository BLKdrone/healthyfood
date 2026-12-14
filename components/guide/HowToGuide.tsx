'use client';

import React, { useEffect, useState } from 'react';
import { Camera, CheckCircle2, Clock } from 'lucide-react';
import { DIALOG_OPEN_EVENT } from '@/components/meal/IntakePopup';
import { useTranslation } from '@/lib/i18n/LanguageContext';

interface HowToGuideProps {
  /** Called when the user finishes or skips */
  onDone: () => void;
  /** Text of the button on the last card */
  doneLabel: string;
  /** Hide "Skip" where there is already a close button */
  canSkip?: boolean;
}

/** Small drawings of the real screens, so people recognise them later. */
function PhotoPicture() {
  return (
    <div className="h-full rounded-3xl bg-stone-900 flex flex-col items-center justify-center gap-4">
      <div className="w-28 h-28 rounded-full border-4 border-dashed border-white/60 flex items-center justify-center text-6xl">🍛</div>
      <div className="w-14 h-14 rounded-full border-4 border-white bg-emerald-600 text-white flex items-center justify-center">
        <Camera className="w-6 h-6" />
      </div>
    </div>
  );
}

function CheckPicture({ button }: { button: string }) {
  const { language } = useTranslation();
  const foods = language === 'th' ? ['🍚 ข้าวสวย', '🍛 แกง'] : ['🍚 Rice', '🍛 Curry'];
  return (
    <div className="h-full rounded-3xl bg-emerald-50 border-2 border-emerald-200 p-5 flex flex-col justify-center gap-3">
      {foods.map((food) => (
        <div key={food} className="flex items-center justify-between rounded-2xl bg-white border-2 border-stone-200 px-4 py-2.5">
          <span className="text-lg font-bold text-stone-900">{food}</span>
          <CheckCircle2 className="w-6 h-6 text-emerald-600" />
        </div>
      ))}
      <div className="rounded-full bg-emerald-600 text-white text-center text-base font-black py-2.5">{button}</div>
    </div>
  );
}

function AtePicture({ question }: { question: string }) {
  return (
    <div className="h-full rounded-3xl bg-amber-50 border-2 border-amber-300 p-5 flex flex-col justify-center gap-5">
      <p className="flex items-center justify-center gap-2 text-lg font-black text-amber-950">
        <Clock className="w-6 h-6 text-amber-700 shrink-0" /> {question}
      </p>
      <div className="text-6xl text-center">🍽️</div>
      <div className="flex items-center gap-3 text-base font-bold text-stone-700">
        0%
        <div className="relative flex-1 h-3 rounded-full bg-stone-200">
          <div className="absolute inset-y-0 left-0 w-3/4 rounded-full bg-emerald-600" />
          <div className="absolute top-1/2 left-3/4 w-7 h-7 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-600 border-4 border-white shadow" />
        </div>
        100%
      </div>
    </div>
  );
}

/** How to use the app, in three picture cards: photo, check, then record what was eaten. */
export function HowToGuide({ onDone, doneLabel, canSkip = true }: HowToGuideProps) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);

  // Keeps the "How much did you eat?" popup away while the guide is on screen
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(DIALOG_OPEN_EVENT, { detail: true }));
    return () => {
      window.dispatchEvent(new CustomEvent(DIALOG_OPEN_EVENT, { detail: false }));
    };
  }, []);

  const cards = [
    { picture: <PhotoPicture />, title: t.guide.photoTitle, text: t.guide.photoText },
    { picture: <CheckPicture button={t.common.save} />, title: t.guide.checkTitle, text: t.guide.checkText },
    { picture: <AtePicture question={t.home.popupTitle} />, title: t.guide.ateTitle, text: t.guide.ateText },
  ];
  const card = cards[index];
  const isLast = index === cards.length - 1;

  return (
    <div className="space-y-5">
      <div className="h-60" aria-hidden="true">
        {card.picture}
      </div>
      <div aria-live="polite" className="text-center space-y-2 min-h-[136px]">
        <p className="text-base font-bold text-emerald-800">
          {t.guide.step.replace('{step}', String(index + 1)).replace('{total}', String(cards.length))}
        </p>
        <h2 className="text-2xl font-black text-stone-900">{card.title}</h2>
        <p className="text-lg text-stone-700">{card.text}</p>
      </div>
      <div className="flex gap-3">
        {index > 0 && (
          <button
            type="button"
            onClick={() => setIndex(index - 1)}
            className="min-h-[52px] px-5 rounded-2xl bg-white border-2 border-stone-300 text-stone-800 text-lg font-bold cursor-pointer"
          >
            {t.welcome.back}
          </button>
        )}
        <button
          type="button"
          onClick={() => (isLast ? onDone() : setIndex(index + 1))}
          className="flex-1 min-h-[52px] px-5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-lg font-bold cursor-pointer"
        >
          {isLast ? doneLabel : t.welcome.next}
        </button>
      </div>
      {canSkip && !isLast && (
        <button
          type="button"
          onClick={onDone}
          className="w-full min-h-[48px] text-base font-bold text-stone-600 underline cursor-pointer"
        >
          {t.guide.skip}
        </button>
      )}
    </div>
  );
}
