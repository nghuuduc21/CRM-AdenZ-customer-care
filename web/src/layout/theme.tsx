import { EmptyState } from '../components/EmptyState';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ConfigProvider, theme as antdTheme, type ThemeConfig } from 'antd';
import viVN from 'antd/locale/vi_VN';

/*
 * Light / dark / follow the device. The choice is a per-browser convenience kept in
 * localStorage (guarded: private windows may refuse it). Colours outside Ant Design come from
 * the CSS variables in global.css, switched by <html data-theme>.
 */

export type ThemeMode = 'light' | 'dark' | 'system';
const KEY = 'lead.theme';
const FONT = "'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";

const readMode = (): ThemeMode => {
  try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch { return 'system'; }
};
const systemDark = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;

const shared = (dark: boolean): ThemeConfig => {
  // Emerald brand (Care): deep green rail, mint selection, #007A47 actions, grey-blue page, white cards.
  const c = dark
    ? { primary: '#2fb37a', bg: '#0d1512', surface: '#16201c', fill: '#1d2924', border: '#2a3a33', strong: '#3b4f46', text: '#e6efeb', muted: '#9fb1aa', selected: '#173d2e', hover: '#1b2a24' }
    : { primary: '#007a47', bg: '#f5f7fa', surface: '#ffffff', fill: '#f3f6f8', border: '#dde5eb', strong: '#c5d1d9', text: '#14211c', muted: '#5a6b66', selected: '#e4f8ee', hover: '#f1f8f4' };
  return {
    algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: c.primary, colorLink: c.primary, colorSuccess: c.primary, colorInfo: c.primary,
      colorBgLayout: c.bg, colorBgContainer: c.surface, colorBgElevated: dark ? '#1c2823' : '#ffffff',
      colorBorder: c.strong, colorBorderSecondary: c.border, colorSplit: c.border,
      colorText: c.text, colorTextSecondary: c.muted, colorFillAlter: c.fill,
      borderRadius: 10, borderRadiusLG: 14, borderRadiusSM: 8,
      controlHeight: 40, fontSize: 15, fontSizeSM: 13, fontSizeLG: 16, fontSizeHeading4: 18, fontSizeHeading5: 16, lineHeight: 1.55,
      fontFamily: FONT, boxShadowTertiary: 'none',
    },
    components: {
      Card: { paddingLG: 22, headerFontSize: 19, headerHeight: 60 },
      Table: { headerBg: c.fill, headerColor: c.muted, headerSplitColor: 'transparent', borderColor: c.border, rowHoverBg: c.hover, rowSelectedBg: c.selected, rowSelectedHoverBg: c.selected, cellPaddingBlock: 14, cellFontSize: 15 },
      Tabs: { titleFontSize: 16 },
      Button: { fontWeight: 500, primaryShadow: 'none', defaultShadow: 'none' },
      Statistic: { contentFontSize: 30, titleFontSize: 15 },
      Segmented: { itemSelectedColor: c.primary, trackPadding: 4 },
      Drawer: { colorBgElevated: c.surface },
    },
  };
};

const Ctx = createContext<{ mode: ThemeMode; dark: boolean; setMode: (m: ThemeMode) => void }>({ mode: 'system', dark: false, setMode: () => undefined });
export const useThemeMode = () => useContext(Ctx);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readMode);
  const [sysDark, setSysDark] = useState(systemDark);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onChange = () => setSysDark(media.matches);
    media?.addEventListener('change', onChange);
    return () => media?.removeEventListener('change', onChange);
  }, []);
  const dark = mode === 'dark' || (mode === 'system' && sysDark);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  const setMode = (m: ThemeMode) => {
    setModeState(m);
    try { if (m === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, m); } catch { /* not remembered; still applied */ }
  };
  const config = useMemo(() => shared(dark), [dark]);
  return (
    <Ctx.Provider value={{ mode, dark, setMode }}>
      <ConfigProvider locale={viVN} theme={config} renderEmpty={() => <EmptyState compact title="Chưa có dữ liệu" />}>{children}</ConfigProvider>
    </Ctx.Provider>
  );
}

// Applied before React renders, so the page does not flash light first.
try {
  const m = readMode();
  document.documentElement.dataset.theme = m === 'dark' || (m === 'system' && systemDark()) ? 'dark' : 'light';
} catch { /* ignore */ }
