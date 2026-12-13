'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { MessageCircle, Stethoscope } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { ChatThread } from '@/components/chat/ChatThread';
import { DataLayer } from '@/lib/data-layer';
import type { MyChat } from '@/lib/mock-data';
import { useTranslation } from '@/lib/i18n/LanguageContext';

/** Patient's chat with their linked doctor. */
export default function PatientChatPage() {
  const { t } = useTranslation();
  // undefined = loading, null = not linked / not signed in
  const [chat, setChat] = useState<MyChat | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    DataLayer.getMyChat().then((c) => {
      if (!cancelled) setChat(c);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (chat === undefined) {
    return (
      <div className="space-y-3">
        <div className="h-10 w-48 rounded-xl bg-stone-200 animate-pulse" />
        <div className="h-96 rounded-3xl bg-stone-100 animate-pulse" />
      </div>
    );
  }

  if (chat === null) {
    return (
      <Card variant="white" className="p-6 text-center space-y-3">
        <MessageCircle className="w-10 h-10 text-sky-500 mx-auto" />
        <h1 className="text-lg font-black text-stone-900">{t.chat.notLinkedTitle}</h1>
        <p className="text-sm text-stone-600">{t.chat.notLinkedDesc}</p>
        <Link
          href="/login"
          className="inline-block text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-4 py-2 rounded-2xl"
        >
          {t.chat.goToProfile}
        </Link>
      </Card>
    );
  }

  return (
    <ChatThread
      patientId={chat.myId}
      doctorId={chat.doctorId}
      myId={chat.myId}
      otherName={chat.doctorName || t.chat.yourDoctor}
      otherAvatar={{ kind: 'doctor' }}
      emptyText={t.chat.emptyPatient}
      backHref="/home"
      canEditPin={false}
      menuLinks={[{ label: t.chat.menuMyDoctor, href: '/login#my-doctor', icon: Stethoscope }]}
    />
  );
}
