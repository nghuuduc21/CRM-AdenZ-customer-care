import { Avatar } from 'antd';

// Soft background + strong ink per person; the colour comes from the name, so one person always looks the same.
const PALETTE = [
  ['#e4f8ee', '#007a47'], ['#e4edfb', '#1d5fc8'], ['#fbefd9', '#9a5b00'], ['#efe8fd', '#6b3fc4'],
  ['#fde6ea', '#b3263f'], ['#dff4f6', '#0b7285'], ['#f1f0e4', '#6b6410'], ['#fde9dc', '#b4541a'],
];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** "Sale Minh Anh" → "MA"; "Nguyễn Thảo Vy" → "TV"; empty → "?". */
export function initials(name: string | null | undefined) {
  const words = (name ?? '').replace(/^Sale\s+/i, '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const two = words.length >= 2 ? words[words.length - 2]![0]! + words[words.length - 1]![0]! : words[0]!.slice(0, 2);
  return two.toLocaleUpperCase('vi');
}

export function PersonAvatar({ name, size = 36 }: { name: string | null | undefined; size?: number }) {
  const [bg, ink] = PALETTE[hash(name ?? '') % PALETTE.length]!;
  return (
    <Avatar size={size} aria-hidden style={{ background: bg, color: ink, fontWeight: 700, fontSize: Math.round(size * 0.38), flex: 'none', border: 0 }}>
      {initials(name)}
    </Avatar>
  );
}

/** Avatar + name on one line (tables, cards). */
export function Person({ name, size = 32, strong }: { name: string | null | undefined; size?: number; strong?: boolean }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
      <PersonAvatar name={name} size={size} />
      <span style={{ fontWeight: strong ? 600 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name || '—'}</span>
    </span>
  );
}
