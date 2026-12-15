import { Segmented } from 'antd';
import { BarsOutlined, ProjectOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router';

/** Khách tiềm năng is one screen with two views: a ranked list and a board by stage. */
export function LeadViewSwitch({ value }: { value: 'list' | 'board' }) {
  const navigate = useNavigate();
  return (
    <Segmented value={value} onChange={(v) => navigate(v === 'list' ? '/khach-tiem-nang' : '/pipeline-lead')}
      options={[{ value: 'list', label: 'Danh sách', icon: <BarsOutlined /> }, { value: 'board', label: 'Theo giai đoạn', icon: <ProjectOutlined /> }]} />
  );
}
