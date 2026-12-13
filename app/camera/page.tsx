'use client';

import React, { useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n/LanguageContext';

function CameraRedirectInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const query = searchParams.toString();
    router.replace(query ? `/?${query}` : '/');
  }, [router, searchParams]);

  return null;
}

function CameraRedirectLoading() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-3">
      <RefreshCw className="w-8 h-8 text-emerald-500 animate-spin" />
      <p className="text-sm font-semibold text-stone-500">{t.common.loading}</p>
    </div>
  );
}

/** Keeps legacy /camera links working by forwarding to the Camera landing page (/). */
export default function CameraRedirectPage() {
  return (
    <Suspense fallback={<CameraRedirectLoading />}>
      <CameraRedirectInner />
      <CameraRedirectLoading />
    </Suspense>
  );
}
