import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useState } from 'react';
import { Alert, App, Button, Card, Flex, Popconfirm, Skeleton, Table, Tag, Typography, Upload } from 'antd';
import { CheckCircleFilled, DeleteOutlined, DownloadOutlined, InboxOutlined } from '@ant-design/icons';
import { del, get, post } from '../../api/client';
import { PageHeader } from '../../components/PageHeader';
import { PageIntro } from '../../components/PageIntro';
import { useSession } from '../../auth/session';

interface Check { key: string; area: string; label: string; affects: string; count: number; total: number; level: 'high' | 'medium' | 'low' }
interface Quality { checks: Check[]; latest_lead: string | null }
interface CheckResult {
  total: number; valid: number; error_count: number; errors: { line: number; message: string }[]; blocked: string | null; ignored_columns: string[];
  open: number; won: number; customers: number; batch?: number;
}
interface Batch { id: number; file_name: string; created_by: string; created_at: string; rows_total: number; rows_imported: number; rows_rejected: number; leads_now: number }

const LEVEL: Record<Check['level'], { label: string; color: string }> = { high: { label: 'Cao', color: 'red' }, medium: { label: 'Vừa', color: 'orange' }, low: { label: 'Thấp', color: 'default' } };
const ORDER = { high: 0, medium: 1, low: 2 };
const nf = new Intl.NumberFormat('vi-VN');
const share = (c: Check) => (c.total ? c.count / c.total : 0);
const pctText = (v: number) => `${(v * 100).toFixed(v > 0 && v < 0.01 ? 1 : 0).replace('.', ',')}%`;

function QualityCard({ data }: { data: Quality }) {
  const issues = data.checks.filter((c) => c.count > 0).sort((a, b) => ORDER[a.level] - ORDER[b.level] || share(b) - share(a));
  const passed = data.checks.filter((c) => c.count === 0);
  return (
    <Card title="Chất lượng dữ liệu" style={{ marginBottom: 16 }}
      extra={data.latest_lead && <Typography.Text type="secondary" style={{ fontSize: 13 }}>Lead mới nhất: {new Date(data.latest_lead).toLocaleDateString('vi-VN')}</Typography.Text>}>
      {issues.length ? (
        <Table<Check> rowKey="key" size="middle" pagination={false} dataSource={issues} scroll={{ x: 760 }} columns={[
          { title: 'Vấn đề', key: 'label', render: (_, c) => <div><div style={{ fontWeight: 600 }}>{c.label}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{c.area}</Typography.Text></div> },
          { title: 'Mức', key: 'level', width: 80, render: (_, c) => <Tag color={LEVEL[c.level].color}>{LEVEL[c.level].label}</Tag> },
          { title: 'Số bản ghi', key: 'n', width: 150, align: 'right', render: (_, c) => <span><b>{nf.format(c.count)}</b> <Typography.Text type="secondary">/ {nf.format(c.total)} · {pctText(share(c))}</Typography.Text></span> },
          { title: 'Ảnh hưởng', dataIndex: 'affects', render: (v: string) => <Typography.Text style={{ fontSize: 13 }}>{v}</Typography.Text> },
        ]} />
      ) : <EmptyState art="done" title="Không phát hiện vấn đề" />}
      {passed.length > 0 && (
        <Flex wrap gap={8} style={{ marginTop: 16 }}>
          {passed.map((c) => <Tag key={c.key} icon={<CheckCircleFilled />} color="success" style={{ marginInlineEnd: 0 }}>{c.label}: không có</Tag>)}
        </Flex>
      )}
    </Card>
  );
}

function ImportCard({ onDone }: { onDone: () => void }) {
  const { message } = App.useApp();
  const [file, setFile] = useState<{ name: string; csv: string } | null>(null);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const reset = () => { setFile(null); setResult(null); };

  const read = async (f: File) => {
    const csv = await f.text();
    if (csv.includes('�')) { message.error('File không phải UTF-8. Trong Excel chọn Lưu thành "CSV UTF-8".'); return false; }
    setBusy(true);
    try { setFile({ name: f.name, csv }); setResult(await post<CheckResult>('/api/data/import/check', { file_name: f.name, csv })); }
    catch (e) { message.error((e as Error).message); reset(); }
    finally { setBusy(false); }
    return false;
  };
  const commit = async () => {
    if (!file) return;
    setBusy(true);
    const hide = message.loading('Đang nhập và chấm điểm lại toàn bộ khách, mất khoảng 15 giây…', 0);
    try {
      const r = await post<CheckResult>('/api/data/import', { file_name: file.name, csv: file.csv });
      message.success(`Đã nhập ${nf.format(r.valid)} lead và chấm điểm lại.`);
      reset(); onDone();
    } catch (e) { message.error((e as Error).message); }
    finally { hide(); setBusy(false); }
  };

  return (
    <Card title="Nhập dữ liệu ẩn danh (CSV)" style={{ marginBottom: 16 }}
      extra={<Button icon={<DownloadOutlined />} href="/api/data/import/template">File mẫu</Button>}>
      {!result ? (
        <Upload.Dragger accept=".csv,text/csv" showUploadList={false} beforeUpload={read} disabled={busy}>
          <p className="ant-upload-drag-icon"><InboxOutlined /></p>
          <p className="ant-upload-text">Kéo file CSV vào đây hoặc bấm để chọn</p>
          <p className="ant-upload-hint">Không chứa họ tên, số điện thoại, email: chỉ ghi có/không</p>
        </Upload.Dragger>
      ) : (
        <Flex vertical gap={12}>
          <Typography.Text strong>{file?.name}</Typography.Text>
          {result.blocked ? <Alert type="error" showIcon message="Không nhập được file này" description={result.blocked} /> : (
            <>
              <Flex wrap gap={24}>
                <span><b style={{ fontSize: 22 }}>{nf.format(result.valid)}</b> <Typography.Text type="secondary">/ {nf.format(result.total)} dòng hợp lệ</Typography.Text></span>
                <span><b style={{ fontSize: 22 }}>{nf.format(result.open)}</b> <Typography.Text type="secondary">lead đang mở</Typography.Text></span>
                <span><b style={{ fontSize: 22 }}>{nf.format(result.won)}</b> <Typography.Text type="secondary">đã chốt</Typography.Text></span>
                <span><b style={{ fontSize: 22 }}>{nf.format(result.customers)}</b> <Typography.Text type="secondary">khách</Typography.Text></span>
              </Flex>
              {result.ignored_columns.length > 0 && <Alert type="info" showIcon message={`Bỏ qua cột không dùng: ${result.ignored_columns.join(', ')}`} />}
              {result.error_count > 0 && (
                <>
                  <Typography.Text type="danger">{nf.format(result.error_count)} dòng lỗi sẽ không được nhập{result.error_count > result.errors.length ? ` (hiện ${result.errors.length} dòng đầu)` : ''}:</Typography.Text>
                  <Table size="small" rowKey="line" pagination={result.errors.length > 8 ? { pageSize: 8, size: 'small' } : false} dataSource={result.errors}
                    columns={[{ title: 'Dòng', dataIndex: 'line', width: 70 }, { title: 'Lý do', dataIndex: 'message' }]} />
                </>
              )}
            </>
          )}
          <Flex gap={8}>
            {!result.blocked && result.valid > 0 && <Button type="primary" loading={busy} onClick={commit}>Nhập {nf.format(result.valid)} lead</Button>}
            <Button onClick={reset} disabled={busy}>Chọn file khác</Button>
          </Flex>
        </Flex>
      )}
    </Card>
  );
}

/** Admin: how clean the CRM data is, and anonymised imports (each one removable). */
export function DataPage() {
  const { isAdmin } = useSession();
  const { message } = App.useApp();
  const [quality, setQuality] = useState<Quality | null>(null);
  const [batches, setBatches] = useState<Batch[] | null>(null);
  const load = useCallback(() => {
    get<Quality>('/api/data/quality').then(setQuality).catch((e) => message.error((e as Error).message));
    if (isAdmin) get<Batch[]>('/api/data/import/batches').then(setBatches).catch(() => setBatches([]));
  }, [isAdmin, message]);
  useEffect(load, [load]);

  const remove = async (id: number) => {
    const hide = message.loading('Đang xóa và chấm điểm lại…', 0);
    try { await del(`/api/data/import/batches/${id}`); message.success('Đã xóa đợt nhập và chấm điểm lại.'); load(); }
    catch (e) { message.error((e as Error).message); }
    finally { hide(); }
  };

  return (
    <>
      <PageHeader title="Dữ liệu" />
      <PageIntro>
        Hệ thống chấm điểm chỉ tốt bằng dữ liệu CRM. Bảng chất lượng chỉ ra chỗ thiếu, sai và ảnh hưởng tới con số nào.
        File nhập phải ẩn danh: không có họ tên, số điện thoại, email; chỉ ghi khách có hay không có số điện thoại, email.
      </PageIntro>
      {quality ? <QualityCard data={quality} /> : <Card style={{ marginBottom: 16 }}><Skeleton active /></Card>}
      {isAdmin && <ImportCard onDone={load} />}
      {isAdmin && batches && batches.length > 0 && (
        <Card title="Các đợt đã nhập">
          <Table<Batch> rowKey="id" size="middle" pagination={false} dataSource={batches} scroll={{ x: 680 }} columns={[
            { title: 'File', dataIndex: 'file_name', render: (v: string) => <Typography.Text strong>{v}</Typography.Text> },
            { title: 'Lúc nhập', key: 'at', render: (_, b) => <span>{new Date(b.created_at).toLocaleString('vi-VN')} <Typography.Text type="secondary">· {b.created_by}</Typography.Text></span> },
            { title: 'Đã nhập', key: 'n', align: 'right', render: (_, b) => `${nf.format(b.rows_imported)}/${nf.format(b.rows_total)} dòng` },
            { title: 'Lead còn lại', dataIndex: 'leads_now', align: 'right', render: (v: number) => nf.format(v) },
            { title: '', key: 'del', width: 60, render: (_, b) => (
              <Popconfirm title="Xóa đợt nhập này?" description="Xóa mọi lead, khách và đơn của đợt này, kể cả việc đã ghi lại trên các lead đó." okText="Xóa" okButtonProps={{ danger: true }} cancelText="Không" onConfirm={() => remove(b.id)}>
                <Button type="text" danger icon={<DeleteOutlined />} aria-label="Xóa đợt nhập" />
              </Popconfirm>
            ) },
          ]} />
        </Card>
      )}
    </>
  );
}
