import React, { createContext, memo } from 'react';

export const PageActiveContext = createContext(true);

function PageRouteSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="กำลังโหลดหน้า"
      className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5 animate-pulse"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="h-7 w-44 rounded-xl bg-slate-200/80" />
        <div className="h-9 w-28 rounded-xl bg-slate-200/70" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="h-24 rounded-2xl bg-slate-200/70" />
        <div className="h-24 rounded-2xl bg-slate-200/70" />
        <div className="h-24 rounded-2xl bg-slate-200/70" />
        <div className="h-24 rounded-2xl bg-slate-200/70" />
      </div>
      <div className="h-64 rounded-2xl bg-slate-200/60" />
    </div>
  );
}

// Keep page drafts mounted, but defer hidden-page prop updates until activation.
function PersistentPage({ active, className = 'block', children }) {
  return (
    <PageActiveContext.Provider value={Boolean(active)}>
      <div className={active ? className : 'hidden'}>
        <React.Suspense fallback={<PageRouteSkeleton />}>{children}</React.Suspense>
      </div>
    </PageActiveContext.Provider>
  );
}

const MemoizedPersistentPage = memo(PersistentPage, (previous, next) => !previous.active && !next.active);
MemoizedPersistentPage.PageActiveContext = PageActiveContext;

export default MemoizedPersistentPage;
