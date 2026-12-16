import { Segmented } from 'antd';
import { MenuOutlined, ProjectOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router';

/** Khách tiềm năng is one screen with two views: a ranked list and a board by stage. */
export function LeadViewSwitch({ value }: { value: 'list' | 'board' }) {
  const navigate = useNavigate();
  return (
    <Segmented className="care-switch" aria-label="Cách xem" value={value} onChange={(v) => navigate(v === 'list' ? '/khach-tiem-nang' : '/pipeline-lead')}
      options={[{ value: 'list', label: 'Danh sách', icon: <MenuOutlined /> }, { value: 'board', label: 'Pipeline', icon: <ProjectOutlined /> }]} />
  );
}
