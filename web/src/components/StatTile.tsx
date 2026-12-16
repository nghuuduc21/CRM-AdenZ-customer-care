import type { ReactNode } from 'react';

export type Tone = 'green' | 'blue' | 'amber' | 'orange' | 'gray';

/** A headline number with an icon chip. Clickable when `onClick` is given. */
export function StatTile({ icon, label, value, note, tone = 'green', onClick }: {
  icon: ReactNode; label: ReactNode; value: ReactNode; note?: ReactNode; tone?: Tone; onClick?: () => void;
}) {
  return (
    <div className={`care-stat${onClick ? ' clickable' : ''}`} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter') onClick(); } : undefined}>
      <span className={`care-chip ${tone}`}>{icon}</span>
      <div style={{ minWidth: 0 }}>
        <div className="care-stat-label">{label}</div>
        <div className="care-stat-value">{value}</div>
        {note && <div className="care-stat-note">{note}</div>}
      </div>
    </div>
  );
}
