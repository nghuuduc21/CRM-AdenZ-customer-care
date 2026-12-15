import { useState, type ReactNode } from 'react';
import { Button, Flex, Typography } from 'antd';
import { BulbOutlined } from '@ant-design/icons';

const key = (id: string) => `lead.intro.${id}`;
const hidden = (id: string) => { try { return localStorage.getItem(key(id)) === '1'; } catch { return false; } };

/** Shows every page intro again (from the account menu). */
export function resetIntros() {
  try { Object.keys(localStorage).filter((k) => k.startsWith('lead.intro.')).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
}

/**
 * One short paragraph at the top of a screen: who it is for, what it answers, what to do first.
 * The class demo is seen by people opening the app for the first time, so each screen says what
 * it is for; "Đã hiểu" hides it in this browser.
 */
export function PageIntro({ id, children, steps }: { id: string; children: ReactNode; steps?: ReactNode[] }) {
  const [closed, setClosed] = useState(() => hidden(id));
  if (closed) return null;
  return (
    <div style={{ background: 'var(--accent-soft)', border: '1px solid var(--border)', borderRadius: 16, padding: '14px 18px', marginBottom: 20 }}>
      <Flex gap={14} align="start">
        <BulbOutlined style={{ color: 'var(--accent)', fontSize: 20, marginTop: 3 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div>{children}</div>
          {steps && (
            <ol style={{ margin: '8px 0 0', paddingInlineStart: 20, display: 'grid', gap: 2 }}>
              {steps.map((s, i) => <li key={i}><Typography.Text>{s}</Typography.Text></li>)}
            </ol>
          )}
        </div>
        <Button size="small" type="text" onClick={() => { setClosed(true); try { localStorage.setItem(key(id), '1'); } catch { /* ignore */ } }}>Đã hiểu</Button>
      </Flex>
    </div>
  );
}
