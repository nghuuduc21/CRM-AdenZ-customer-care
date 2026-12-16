// Demo campaigns in each state: one sent 20 days ago (results are measurable), one waiting for
// approval, one draft. Runs after seed:crm, so segments and lead scores already exist.
import 'dotenv/config';
import { pool } from '../db/pool.js';
import { createCampaignRepository } from '../modules/campaigns/campaign.repository.js';
import type { CampaignInput } from '../modules/campaigns/campaign.audience.js';

const DEMO = true;
const repo = createCampaignRepository(pool);
const CAMPAIGNS: (CampaignInput & { state: 'sent' | 'pending' | 'draft' })[] = [
  { state: 'sent', name: 'Gợi ý tour Nhật Bản mùa lá đỏ', goal: 'Khách quan tâm Nhật Bản đặt tour trước mùa thu',
    audience: { destinations: ['Nhật Bản'] }, subject: '{ten} ơi, lịch trình Nhật Bản mùa lá đỏ đã mở',
    body: 'Chào {ten},\n\nAdenZ Travel vừa mở các lịch trình {diem_den} mùa lá đỏ: Tokyo – Phú Sĩ – Kyoto, khởi hành hằng tuần.\n\nTrả lời email này hoặc gọi {sale} để giữ chỗ sớm.\n\nAdenZ Travel' },
  { state: 'pending', name: 'Giữ chân khách cũ cuối năm', goal: 'Khách lâu chưa quay lại đặt tour Tết',
    audience: { segments: ['at_risk', 'dormant'] }, subject: 'AdenZ Travel nhớ bạn, {ten}',
    body: 'Chào {ten},\n\nCảm ơn bạn đã đồng hành cùng AdenZ Travel. Tết này chúng tôi có nhiều hành trình mới dành cho khách quen.\n\n{sale}' },
  { state: 'draft', name: 'Ưu đãi khách rất tiềm năng', goal: '',
    audience: { tiers: ['hot'] }, subject: 'Ưu đãi riêng cho tour {diem_den}', body: 'Chào {ten},\n\n' },
];

const old = await pool.query<{ id: string }>('SELECT id FROM campaigns WHERE is_demo=true');
await pool.query('DELETE FROM messages WHERE campaign_id=ANY($1::bigint[])', [old.rows.map((r) => r.id)]);
await pool.query('DELETE FROM campaigns WHERE is_demo=true');
for (const c of CAMPAIGNS) {
  const id = await repo.create(DEMO, c, 'demo_marketing');
  if (c.state === 'draft') continue;
  await repo.submit(DEMO, id, 'demo_marketing');
  if (c.state === 'pending') continue;
  await repo.approve(DEMO, id, 'demo_admin');
  await repo.send(DEMO, id, 'demo_marketing', new Date(Date.now() - 20 * 86_400_000));
}
const rows = await repo.list(DEMO);
console.log(rows.map((r) => `${r.status}: ${r.name} · gửi ${r.sent ?? 0}, mở ${r.opened ?? 0}, bấm ${r.clicked ?? 0}, đặt tour ${r.buyers ?? 0}`).join('\n'));
await pool.end();
