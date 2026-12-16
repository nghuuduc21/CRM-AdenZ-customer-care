import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useState } from 'react';
import { Alert, App, Button, Card, Col, Flex, Popconfirm, Row, Skeleton, Table, Tag, Tooltip, Typography, Upload } from 'antd';
import { BlockOutlined, CheckCircleFilled, CloudUploadOutlined, CopyOutlined, DatabaseOutlined, DeleteOutlined, DownloadOutlined, FileTextOutlined, FolderOpenOutlined, HistoryOutlined, UserOutlined, WarningOutlined } from '@ant-design/icons';
import { del, get, post } from '../../api/client';
import { PageIntro } from '../../components/PageIntro';
import { useSession } from '../../auth/session';

interface Check { key: string; area: string; label: string; affects: string; count: number; total: number; level: 'high' | 'medium' | 'low' }
interface Quality { checks: Check[]; latest_lead: string | null }
interface CheckResult {
  total: number; valid: number; error_count: number; errors: { line: number; message: string }[]; blocked: string | null; ignored_columns: string[];
  open: number; won: number; customers: number; batch?: number;
}
interface Batch { id: number; file_name: string; created_by: string; created_at: string; rows_total: number; rows_imported: number; rows_rejected: number; leads_now: number }

const LEVEL: Record<Check['level'], { label: string; tone: string }> = { high: { label: 'Cao', tone: 'red' }, medium: { label: 'Trung bình', tone: 'amber' }, low: { label: 'Thấp', tone: 'green' } };
/** Icon for a check, from its wording. */
const checkIcon = (c: Check) => {
  const t = `${c.label} ${c.area}`.toLocaleLowerCase('vi');
  if (t.includes('liên hệ') || t.includes('điện thoại') || t.includes('email')) return <UserOutlined />;
  if (t.includes('trùng')) return <CopyOutlined />;
  if (t.includes('định dạng') || t.includes('sai') || t.includes('ngày')) return <WarningOutlined />;
  return <BlockOutlined />;
};
function CardHead({ icon, title, sub, extra }: { icon: React.ReactNode; title: string; sub: string; extra?: React.ReactNode }) {
  return (
    <div className="care-card-intro" style={{ alignItems: 'flex-start' }}>
      <span className="care-chip green lg">{icon}</span>
      <div style={{ flex: 1, minWidth: 0 }}><div className="care-card-title" style={{ fontSize: 24 }}>{title}</div><Typography.Text type="secondary">{sub}</Typography.Text></div>
      {extra}
    </div>
  );
}
const ORDER = { high: 0, medium: 1, low: 2 };
const nf = new Intl.NumberFormat('vi-VN');
const share = (c: Check) => (c.total ? c.count / c.total : 0);
const pctText = (v: number) => `${(v * 100).toFixed(v > 0 && v < 0.01 ? 1 : 0).replace('.', ',')}%`;

function QualityCard({ data }: { data: Quality }) {
  const issues = data.checks.filter((c) => c.count > 0).sort((a, b) => ORDER[a.level] - ORDER[b.level] || share(b) - share(a));
  const passed = data.checks.filter((c) => c.count === 0);
  return (
    <Card style={{ height: '100%' }}>
      <CardHead icon={<DatabaseOutlined />} title="Chất lượng dữ liệu" sub={`Các vấn đề dữ liệu ảnh hưởng tới phân tích và dự đoán${data.latest_lead ? ` · lead mới nhất ${new Date(data.latest_lead).toLocaleDateString('vi-VN')}` : ''}.`} />
      {issues.length ? (
        <Table<Check> rowKey="key" size="middle" pagination={false} dataSource={issues} scroll={{ x: 480 }} columns={[
          { title: 'Vấn đề', key: 'label', render: (_, c) => <Flex gap={12} align="flex-start"><span style={{ fontSize: 20, color: 'var(--muted)', marginTop: 2 }}>{checkIcon(c)}</span><div><div style={{ fontWeight: 600 }}>{c.label}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{c.area} · {c.affects}</Typography.Text></div></Flex> },
          { title: 'Mức', key: 'level', width: 110, align: 'center', render: (_, c) => <span className={`care-pill sm ${LEVEL[c.level].tone}`}>{LEVEL[c.level].label}</span> },
          { title: 'Số bản ghi', key: 'n', width: 130, align: 'center', render: (_, c) => <Tooltip title={`${nf.format(c.count)} / ${nf.format(c.total)} bản ghi · ${pctText(share(c))}`}><span><b className="num" style={{ fontSize: 16 }}>{nf.format(c.count)}</b><div style={{ fontSize: 12, color: 'var(--muted)' }}>{pctText(share(c))}</div></span></Tooltip> },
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
    <Card style={{ height: '100%' }}>
      <CardHead icon={<CloudUploadOutlined />} title="Nhập dữ liệu ẩn danh (CSV)" sub="Tải lên tệp đã ẩn danh để kiểm tra trước, rồi nhập vào hệ thống." />
      {!result ? (
        <>
          <Upload.Dragger className="care-dropzone" accept=".csv,text/csv" showUploadList={false} beforeUpload={read} disabled={busy}>
            <div className="care-csv-icon" aria-hidden><FileTextOutlined /><span>CSV</span></div>
            <p style={{ fontSize: 18, fontWeight: 700, margin: '10px 0 2px' }}>{busy ? 'Đang kiểm tra…' : 'Kéo và thả tệp CSV vào đây'}</p>
            <p style={{ color: 'var(--muted)', margin: 0 }}>hoặc chọn tệp từ thiết bị của bạn</p>
            <p style={{ color: 'var(--muted)', fontStyle: 'italic', fontSize: 13, margin: '4px 0 12px' }}>CSV UTF-8 · không chứa họ tên, số điện thoại, email: chỉ ghi có/không</p>
            <Button icon={<FolderOpenOutlined />} loading={busy}>Chọn tệp</Button>
          </Upload.Dragger>
          <Flex justify="center" style={{ marginTop: 12 }}><Button type="link" icon={<DownloadOutlined />} href="/api/data/import/template">Tải file mẫu</Button></Flex>
        </>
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
      <PageIntro>
        Hệ thống chấm điểm chỉ tốt bằng dữ liệu CRM. Bảng chất lượng chỉ ra chỗ thiếu, sai và ảnh hưởng tới con số nào.
        File nhập phải ẩn danh: không có họ tên, số điện thoại, email; chỉ ghi khách có hay không có số điện thoại, email.
      </PageIntro>
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} xl={isAdmin ? 14 : 24}>{quality ? <QualityCard data={quality} /> : <Card><Skeleton active /></Card>}</Col>
        {isAdmin && <Col xs={24} xl={10}><ImportCard onDone={load} /></Col>}
      </Row>
      {isAdmin && batches && (
        <Card>
          <CardHead icon={<HistoryOutlined />} title="Các đợt đã nhập" sub="Lịch sử các tệp đã kiểm tra và nhập vào hệ thống. Xóa một đợt để gỡ toàn bộ dữ liệu của đợt đó." />
          <Table<Batch> rowKey="id" size="middle" pagination={false} dataSource={batches} scroll={{ x: 680 }} locale={{ emptyText: <EmptyState compact title="Chưa nhập đợt nào" /> }} columns={[
            { title: 'Tệp dữ liệu', dataIndex: 'file_name', render: (v: string) => <Flex gap={12} align="center"><span className="care-csv-icon sm" aria-hidden><FileTextOutlined /><span>CSV</span></span><Typography.Text strong>{v}</Typography.Text></Flex> },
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
