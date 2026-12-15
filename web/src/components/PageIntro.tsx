import { useSyncExternalStore, type ReactNode } from 'react';
import { Typography } from 'antd';
import { QuestionCircleOutlined } from '@ant-design/icons';

/*
 * Page help. Hidden by default so screens stay clean; the "?" button in the header shows it on
 * every page at once (remembered in this browser) for anyone learning the app.
 */
const KEY = 'care.help';
const listeners = new Set<() => void>();
const read = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
export function setHelp(on: boolean) {
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* not remembered */ }
  listeners.forEach((l) => l());
}
export function useHelp() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, read);
}

export function PageIntro({ children, steps }: { id?: string; children: ReactNode; steps?: ReactNode[] }) {
  if (!useHelp()) return null;
  return (
    <div style={{ background: 'var(--accent-soft)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 16px', marginBottom: 20, display: 'flex', gap: 12 }}>
      <QuestionCircleOutlined style={{ color: 'var(--accent)', fontSize: 18, marginTop: 3 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div>{children}</div>
        {steps && (
          <ol style={{ margin: '6px 0 0', paddingInlineStart: 20, display: 'grid', gap: 2 }}>
            {steps.map((s, i) => <li key={i}><Typography.Text>{s}</Typography.Text></li>)}
          </ol>
        )}
      </div>
    </div>
  );
}
