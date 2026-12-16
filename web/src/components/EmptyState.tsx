import type { ReactNode } from 'react';
import { Illustration, type Art } from './Illustration';

/** Illustrated empty state; `compact` for inside tables and drawers. */
export function EmptyState({ art = 'search', title, children, compact }: { art?: Art; title: ReactNode; children?: ReactNode; compact?: boolean }) {
  return (
    <div className={`care-empty${compact ? ' compact' : ''}`}>
      <Illustration art={art} width={compact ? 120 : 200} />
      <div className="care-empty-title">{title}</div>
      {children && <div className="care-empty-body">{children}</div>}
    </div>
  );
}
