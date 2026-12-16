import { FacebookFilled, GlobalOutlined, GoogleOutlined, RetweetOutlined, ShopOutlined, TeamOutlined, AimOutlined, FlagOutlined } from '@ant-design/icons';

/** A recognisable mark for a lead source, picked from its name; series colour for its bar. */
export function sourceStyle(name: string): { icon: React.ReactNode; color: string } {
  const n = name.toLocaleLowerCase('vi');
  if (n.includes('zalo')) return { icon: <span className="care-zalo">Zalo</span>, color: '#7c4ddb' };
  if (n.includes('facebook') || n.includes('fanpage')) return { icon: <FacebookFilled style={{ color: '#1877f2' }} />, color: '#0a8a4f' };
  if (n.includes('google')) return { icon: <GoogleOutlined style={{ color: '#d9473b' }} />, color: '#d9473b' };
  if (n.includes('website') || n.includes('web')) return { icon: <GlobalOutlined style={{ color: '#0a8a4f' }} />, color: '#1d7fe0' };
  if (n.includes('giới thiệu')) return { icon: <TeamOutlined style={{ color: '#e09b16' }} />, color: '#e0a400' };
  if (n.includes('quay lại')) return { icon: <RetweetOutlined style={{ color: '#0b7285' }} />, color: '#0b9aa8' };
  if (n.includes('văn phòng')) return { icon: <ShopOutlined style={{ color: '#e5566b' }} />, color: '#ee6b7d' };
  if (n.includes('hội chợ')) return { icon: <FlagOutlined style={{ color: '#b4541a' }} />, color: '#c97a2b' };
  return { icon: <AimOutlined style={{ color: 'var(--muted)' }} />, color: 'var(--chart-bar)' };
}

export function SourceIcon({ name }: { name: string }) {
  return <span className="care-source-icon" aria-hidden>{sourceStyle(name).icon}</span>;
}
