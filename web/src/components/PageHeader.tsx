import type { ReactNode } from 'react';
import { Flex, Typography } from 'antd';

export function PageHeader({ title, description, extra, back }: { title: ReactNode; description?: ReactNode; extra?: ReactNode; back?: ReactNode }) {
  return (
    <div style={{ marginBottom: 24 }}>
      {back}
      <Flex wrap gap={16} justify="space-between" align="center">
        <div style={{ minWidth: 0 }}>
          <Typography.Title level={2} style={{ margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: -0.2 }}>{title}</Typography.Title>
          {description && <Typography.Text type="secondary" style={{ display: 'block', marginTop: 4 }}>{description}</Typography.Text>}
        </div>
        {extra}
      </Flex>
    </div>
  );
}
