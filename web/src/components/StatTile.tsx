import type { ReactNode } from 'react';

export type Tone = 'green' | 'blue' | 'amber' | 'orange' | 'gray' | 'purple' | 'red';

/** A headline number: icon and label on top, the number, a short note. Clickable when `onClick` is given. */
export function StatTile({ icon, label, value, note, tone = 'green', onClick, active, layout = 'stack' }: {
  icon: ReactNode; label: ReactNode; value: ReactNode; note?: ReactNode; tone?: Tone; onClick?: () => void; active?: boolean;
  /** "stack": label over number (dashboards); "side": icon left, label and number right (Hôm nay). */
  layout?: 'stack' | 'side';
}) {
  const cls = `care-stat ${layout}${onClick ? ' clickable' : ''}${active ? ' active' : ''}`;
  const a11y = onClick ? { role: 'button', tabIndex: 0, 'aria-pressed': active, onClick, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } } : {};
  if (layout === 'side') {
    return (
      <div className={cls} {...a11y}>
        <span className={`care-chip lg ${tone}`}>{icon}</span>
        <div style={{ minWidth: 0 }}>
          <div className="care-stat-label">{label}</div>
          <div className="care-stat-value">{value}</div>
          {note && <div className="care-stat-note">{note}</div>}
        </div>
      </div>
    );
  }
  return (
    <div className={cls} {...a11y}>
      <div className="care-stat-top"><span className={`care-chip ${tone}`}>{icon}</span><span className="care-stat-label">{label}</span></div>
      <div className="care-stat-value">{value}</div>
      {note && <div className="care-stat-note">{note}</div>}
    </div>
  );
}
