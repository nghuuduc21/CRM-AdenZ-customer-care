import { Button, Checkbox, Drawer, Flex, Form, Input, InputNumber, Select, Typography } from 'antd';
import { CloseOutlined } from '@ant-design/icons';
import { SEGMENT_LABEL } from '../segments/segment.labels';
import { COND_LABEL, STEP_LABEL, TIER_TEXT, defaultCond, type Condition, type Step, type Tier } from './automation.model';

const VARS = <Typography.Text type="secondary" style={{ fontSize: 13 }}>Biến: <code>{'{ten}'}</code> tên khách · <code>{'{diem_den}'}</code> điểm đến quan tâm · <code>{'{sale}'}</code> sale phụ trách</Typography.Text>;

export function ConditionFields({ value, onChange, trigger }: { value: Condition; onChange: (c: Condition) => void; trigger?: boolean }) {
  const types = (Object.keys(COND_LABEL) as Condition['type'][]).filter((t) => !trigger || t !== 'has_email');
  return (
    <>
      <Form.Item label={trigger ? 'Khách vào luồng khi' : 'Điều kiện'}>
        <Select value={value.type} onChange={(t) => onChange(defaultCond(t))} options={types.map((t) => ({ value: t, label: COND_LABEL[t] }))} />
      </Form.Item>
      {value.type === 'lead_tier' && (
        <Form.Item label="Mức">
          <Checkbox.Group value={value.tiers} onChange={(v) => onChange({ ...value, tiers: v as Tier[] })}
            options={(['hot', 'warm', 'cold'] as Tier[]).map((t) => ({ value: t, label: TIER_TEXT[t] }))} />
        </Form.Item>
      )}
      {value.type === 'segment' && (
        <Form.Item label="Phân khúc">
          <Select mode="multiple" value={value.segments} onChange={(v) => onChange({ ...value, segments: v })}
            options={Object.entries(SEGMENT_LABEL).map(([k, v]) => ({ value: k, label: v.label }))} />
        </Form.Item>
      )}
      {value.type === 'new_lead' && (
        <Form.Item label="Số ngày">
          <InputNumber min={1} max={365} value={value.days} onChange={(v) => onChange({ ...value, days: Number(v) || 1 })} addonAfter="ngày" />
        </Form.Item>
      )}
    </>
  );
}

/** Side panel to edit the selected step (or the trigger). */
export function StepEditor({ step, trigger, onStep, onTrigger, onClose }: {
  step: Step | null; trigger: Condition | null; onStep: (s: Step) => void; onTrigger: (c: Condition) => void; onClose: () => void;
}) {
  const open = !!step || !!trigger;
  const title = trigger ? 'Điều kiện bắt đầu' : step ? STEP_LABEL[step.type] : '';
  return (
    <Drawer open={open} onClose={onClose} title={title} width={420} destroyOnClose closable={false}
      extra={<Button type="text" icon={<CloseOutlined />} aria-label="Đóng" onClick={onClose} />}>
      <Form layout="vertical">
        {trigger && <ConditionFields trigger value={trigger} onChange={onTrigger} />}
        {step?.type === 'wait' && (
          <Form.Item label="Chờ"><InputNumber min={1} max={365} value={step.days} onChange={(v) => onStep({ ...step, days: Number(v) || 1 })} addonAfter="ngày" /></Form.Item>
        )}
        {step?.type === 'if' && <ConditionFields value={step.cond} onChange={(cond) => onStep({ ...step, cond })} />}
        {step?.type === 'email' && (
          <Flex vertical>
            <Form.Item label="Tiêu đề"><Input value={step.subject} maxLength={200} onChange={(e) => onStep({ ...step, subject: e.target.value })} /></Form.Item>
            <Form.Item label="Nội dung" extra={VARS}>
              <Input.TextArea value={step.body} maxLength={5000} autoSize={{ minRows: 8, maxRows: 18 }} onChange={(e) => onStep({ ...step, body: e.target.value })} />
            </Form.Item>
          </Flex>
        )}
        {step?.type === 'task' && (
          <Form.Item label="Việc sale cần làm" extra={VARS}><Input value={step.title} maxLength={200} onChange={(e) => onStep({ ...step, title: e.target.value })} /></Form.Item>
        )}
        {step?.type === 'assign' && (
          <Form.Item label="Ghi chú cho sale" extra={VARS}><Input value={step.note} maxLength={300} onChange={(e) => onStep({ ...step, note: e.target.value })} /></Form.Item>
        )}
      </Form>
    </Drawer>
  );
}
