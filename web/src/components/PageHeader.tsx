import type { ReactNode } from 'react';

/** Page opener: icon tile, large title, one line of description, actions on the right. */
export function PageHeader({ title, description, extra, back, icon, kicker }: {
  title: ReactNode; description?: ReactNode; extra?: ReactNode; back?: ReactNode; icon?: ReactNode; kicker?: ReactNode;
}) {
  return (
    <div className="care-page-head">
      {back}
      <div className="care-page-head-row">
        {icon && <span className="care-page-icon">{icon}</span>}
        <div style={{ minWidth: 0, flex: 1 }}>
          {kicker && <div className="care-page-kicker">{kicker}</div>}
          <h1 className="care-page-title">{title}</h1>
          {description && <div className="care-page-desc">{description}</div>}
        </div>
        {extra && <div className="care-page-extra">{extra}</div>}
      </div>
    </div>
  );
}
