import { Suspense } from 'react';
import { JobRadarApp } from '@/components/JobRadarApp';

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl px-4 py-12 text-center text-sm text-slate-500">
          Loading Canada Job Radar...
        </div>
      }
    >
      <JobRadarApp />
    </Suspense>
  );
}
