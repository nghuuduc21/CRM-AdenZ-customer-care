import type { ReactNode } from 'react';
import { AimOutlined, CrownOutlined, HeartOutlined, PauseCircleOutlined, ShoppingOutlined, SyncOutlined, UserAddOutlined } from '@ant-design/icons';
import { SEGMENT_LABEL as SEGMENT } from './segment.labels';

const SEG_STYLE: Record<string, { tone: string; icon: ReactNode }> = {
  vip: { tone: 'green', icon: <CrownOutlined /> }, loyal: { tone: 'green', icon: <HeartOutlined /> },
  new: { tone: 'blue', icon: <UserAddOutlined /> }, one_time: { tone: 'blue', icon: <ShoppingOutlined /> },
  at_risk: { tone: 'amber', icon: <SyncOutlined /> }, dormant: { tone: 'gray', icon: <PauseCircleOutlined /> },
  prospect_hot: { tone: 'red', icon: <AimOutlined /> }, prospect_warm: { tone: 'amber', icon: <AimOutlined /> }, prospect_cold: { tone: 'gray', icon: <AimOutlined /> },
};
/** Segment as a labelled pill: icon + words + colour. */
export const SegmentTag = ({ code, large }: { code: string; large?: boolean }) => (
  <span className={`care-seg ${SEG_STYLE[code]?.tone ?? 'gray'}${large ? ' lg' : ''}`}>{SEG_STYLE[code]?.icon}{SEGMENT[code]?.label ?? code}</span>
);

