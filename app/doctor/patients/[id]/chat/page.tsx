'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, BarChart3, CalendarDays, SlidersHorizontal } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { ChatThread } from '@/components/chat/ChatThread';
import { DataLayer } from '@/lib/data-layer';
import type { Profile } from '@/lib/mock-data';
import { useTranslation } from '@/lib/i18n/LanguageContext';

/** Doctor's chat with one linked patient. */
export default function DoctorPatientChatPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  // undefined = loading, null = no access
  const [patient, setPatient] = useState<Profile | null | undefined>(undefined);
  const [myId, setMyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([DataLayer.getPatientProfile(id), DataLayer.getMyUserId()]).then(([profile, uid]) => {
      if (cancelled) return;
      setMyId(uid);
      setPatient(profile && uid ? profile : null);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const backLink = (
    <Link
      href={`/doctor/patients/${id}`}
      className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 hover:text-sky-900"
    >
      <ArrowLeft className="w-3.5 h-3.5" /> {t.chat.backToPatient}
    </Link>
  );

  if (patient === undefined) {
    return (
      <div className="space-y-3">
        <div className="h-8 w-40 rounded-xl bg-stone-200 animate-pulse" />
        <div className="h-96 rounded-3xl bg-stone-100 animate-pulse" />
      </div>
    );
  }

  if (patient === null || !myId) {
    return (
      <div className="space-y-4">
        {backLink}
        <Card variant="white" className="p-6 text-center text-sm font-semibold text-stone-600">
          {t.doctorPortal.noAccess}
        </Card>
      </div>
    );
  }

  const base = `/doctor/patients/${patient.id}`;
  return (
    <ChatThread
      patientId={patient.id}
      doctorId={myId}
      myId={myId}
      otherName={patient.display_name}
      otherAvatar={{ kind: 'patient', mascot: patient.avatar_mascot || 'happy' }}
      emptyText={t.chat.emptyDoctor}
      backHref={base}
      canEditPin
      menuLinks={[
        { label: t.chat.menuSummary, href: `${base}?view=30`, icon: BarChart3 },
        { label: t.chat.menuDay, href: `${base}?view=day`, icon: CalendarDays },
        { label: t.chat.menuLimits, href: `${base}?view=limits`, icon: SlidersHorizontal },
      ]}
    />
  );
}
