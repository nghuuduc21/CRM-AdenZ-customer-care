// Flat AdenZ illustrations drawn in SVG. Colours come from CSS variables (--il-*), so they follow light/dark mode.
import type { ReactNode } from 'react';

export type Art = 'journey' | 'done' | 'search' | 'flow' | 'chart';

const pin = (x: number, y: number, fill = 'var(--il-red)') => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M0 0c-7 0-12 5-12 12 0 9 12 20 12 20s12-11 12-20c0-7-5-12-12-12z" fill={fill} />
    <circle cy="12" r="4.5" fill="var(--il-paper)" />
  </g>
);
const plane = (x: number, y: number, rot = -18, s = 1) => (
  <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
    <path d="M-22 0 L18 -3 Q26 0 18 3 Z" fill="var(--il-paper)" stroke="var(--il-deep)" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M-2 -2 L-12 -16 L-6 -16 L8 -2 Z M-2 2 L-12 16 L-6 16 L8 2 Z" fill="var(--il-a)" />
    <path d="M-20 -1 L-26 -9 L-22 -9 L-14 -1 Z" fill="var(--il-a)" />
  </g>
);

const ART: Record<Art, ReactNode> = {
  journey: (
    <>
      <circle cx="120" cy="80" r="74" fill="var(--il-b)" />
      <circle cx="78" cy="36" r="13" fill="var(--il-sun)" />
      <path d="M38 126 L82 72 L112 104 L138 78 L196 126 Z" fill="var(--il-a)" opacity=".85" />
      <path d="M70 126 L120 92 L150 112 L170 98 L210 126 Z" fill="var(--il-deep)" opacity=".9" />
      <path d="M82 72 L90 82 L82 80 L74 82 Z" fill="var(--il-paper)" />
      <rect x="20" y="124" width="200" height="4" rx="2" fill="var(--il-line)" />
      <path d="M44 104 C 70 40, 130 30, 166 66" fill="none" stroke="var(--il-deep)" strokeWidth="2" strokeDasharray="3 6" strokeLinecap="round" />
      {pin(44, 92)}
      {plane(170, 70, 32, 0.8)}
    </>
  ),
  done: (
    <>
      <circle cx="120" cy="80" r="70" fill="var(--il-b)" />
      <circle cx="170" cy="44" r="12" fill="var(--il-sun)" />
      <rect x="78" y="62" width="84" height="60" rx="10" fill="var(--il-a)" />
      <rect x="104" y="50" width="32" height="16" rx="6" fill="none" stroke="var(--il-deep)" strokeWidth="4" />
      <rect x="78" y="84" width="84" height="6" fill="var(--il-deep)" opacity=".35" />
      <circle cx="152" cy="112" r="17" fill="var(--il-paper)" stroke="var(--il-a)" strokeWidth="3" />
      <path d="M144 112 l6 6 l10 -12" fill="none" stroke="var(--il-a)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="40" y="126" width="160" height="4" rx="2" fill="var(--il-line)" />
    </>
  ),
  search: (
    <>
      <circle cx="120" cy="80" r="70" fill="var(--il-b)" />
      <path d="M62 50 L94 40 L128 50 L160 40 L160 112 L128 122 L94 112 L62 122 Z" fill="var(--il-paper)" stroke="var(--il-line)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M94 40 V112 M128 50 V122" stroke="var(--il-line)" strokeWidth="2" />
      <path d="M72 96 C 86 70, 104 92, 116 72" fill="none" stroke="var(--il-a)" strokeWidth="2" strokeDasharray="3 5" strokeLinecap="round" />
      {pin(116, 52)}
      <circle cx="160" cy="104" r="18" fill="var(--il-paper)" fillOpacity=".6" stroke="var(--il-deep)" strokeWidth="5" />
      <path d="M173 117 L188 132" stroke="var(--il-deep)" strokeWidth="7" strokeLinecap="round" />
    </>
  ),
  flow: (
    <>
      <circle cx="120" cy="80" r="70" fill="var(--il-b)" />
      <rect x="56" y="78" width="64" height="44" rx="6" fill="var(--il-paper)" stroke="var(--il-line)" strokeWidth="2" />
      <path d="M58 80 L88 102 L118 80" fill="none" stroke="var(--il-a)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M118 84 C 140 80, 150 60, 168 52" fill="none" stroke="var(--il-deep)" strokeWidth="2" strokeDasharray="3 6" strokeLinecap="round" />
      <path d="M150 40 L196 30 L174 72 L168 56 Z" fill="var(--il-a)" />
      <path d="M168 56 L196 30 L176 60 Z" fill="var(--il-deep)" />
      <circle cx="64" cy="48" r="10" fill="var(--il-sun)" />
    </>
  ),
  chart: (
    <>
      <circle cx="120" cy="80" r="70" fill="var(--il-b)" />
      <rect x="62" y="40" width="116" height="84" rx="10" fill="var(--il-paper)" stroke="var(--il-line)" strokeWidth="2" />
      <rect x="80" y="92" width="14" height="20" rx="3" fill="var(--il-line)" />
      <rect x="102" y="78" width="14" height="34" rx="3" fill="var(--il-a)" opacity=".6" />
      <rect x="124" y="64" width="14" height="48" rx="3" fill="var(--il-a)" />
      <rect x="146" y="56" width="14" height="56" rx="3" fill="var(--il-deep)" />
      <circle cx="176" cy="42" r="14" fill="var(--il-sun)" />
      <path d="M176 34 V42 L182 46" fill="none" stroke="var(--il-paper)" strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
};

export function Illustration({ art, width = 180 }: { art: Art; width?: number }) {
  return <svg viewBox="0 0 240 160" width={width} height={(width * 160) / 240} aria-hidden="true" style={{ display: 'block', flex: 'none' }}>{ART[art]}</svg>;
}
