import type { Pool } from 'pg';
import { ruleTier, type Weights } from '../scoring/scoring.constants.js';
import { DESTINATIONS, OUTCOME_DAYS, REPORT_AGE, SNAPSHOT_AGES, sourceGroup } from './lead-scoring.constants.js';
import { FEATURES, loadLeadFacts, vectorize, type LeadFacts } from './lead-scoring.features.js';
import {
  averagePrecision, brier, calibration, confusion, contributions, fitLogistic, liftTable, oddsRatio, predict,
  quantile, rocAuc, topShare, type LogisticModel,
} from './lead-scoring.model.js';

export const ALGORITHM = 'logistic_regression_ridge_v1';
const TEST_SHARE = 0.2, HOT_SHARE = 0.2, WARM_SHARE = 0.3, MIN_LABELS = 200;

export interface StoredModel extends LogisticModel {
  features: string[];
  thresholds: { hot: number; warm: number };
  base_rate: number;
}

type Tier = 'hot' | 'warm' | 'cold';

// The hand-set scorecard already used by the app (Settings → weights), applied
// to the same first-week facts so the two methods are compared fairly.
export function ruleBreakdown(f: LeadFacts, w: Weights) {
  const parts: { points: number; why: string }[] = [];
  const add = (points: number, why: string) => { if (points) parts.push({ points, why }); };
  if (f.response_minutes === null) add(w.status_new, 'lead mới, chưa tiếp nhận');
  else add(w.status_processing, 'lead đang được tư vấn');
  if (f.quote_sent) { add(w.has_quote, 'đã có báo giá'); add(w.quote_done, 'báo giá đã tính xong'); }
  if (f.touches > 0) add(w.touch_14d, 'có tương tác với khách');
  const g = sourceGroup(f.source_name);
  if (g === 'referral' || g === 'returning') add(w.source_referral, 'nguồn giới thiệu / khách cũ');
  else if (g === 'paid_ads') add(w.source_ads, 'nguồn quảng cáo');
  if (f.has_email && f.has_phone) add(w.has_phone_email, 'có đủ số điện thoại và email');
  if (f.email_opened) add(w.opened_30d, 'mở email');
  if (f.email_clicked) add(w.clicked_30d, 'bấm email');
  return parts;
}
export function ruleScore(f: LeadFacts, w: Weights) {
  return Math.max(0, Math.min(100, ruleBreakdown(f, w).reduce((a, p) => a + p.points, 0)));
}

function evaluate(p: number[], y: number[], threshold: number) {
  return {
    roc_auc: rocAuc(p, y), pr_auc: averagePrecision(p, y), brier: brier(p, y),
    top20: topShare(p, y, 0.2), confusion_at_hot: confusion(p, y, threshold),
    lift: liftTable(p, y), calibration: calibration(p, y),
  };
}

export function explain(model: StoredModel, f: LeadFacts) {
  const x = vectorize(f), parts = contributions(model, x);
  return FEATURES.map((d, j) => ({ key: d.key, label: d.label, active: d.binary ? x[j] === 1 : x[j] > 0, value: x[j], impact: parts[j] }))
    .filter((c) => Math.abs(c.impact) >= 0.05 && (c.active || Math.abs(c.impact) >= 0.25))
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
    .slice(0, 5)
    .map((c) => ({ ...c, label: c.active ? c.label : `Chưa có: ${c.label.charAt(0).toLocaleLowerCase('vi')}${c.label.slice(1)}`, impact: Math.round(c.impact * 100) / 100 }));
}

export function nextAction(f: LeadFacts, tier: Tier) {
  if (f.response_minutes === null) return 'Gọi ngay: lead chưa được liên hệ';
  if (tier === 'hot' && !f.quote_sent) return 'Gửi báo giá trong hôm nay';
  if (tier === 'hot') return 'Chốt đơn: hẹn gặp hoặc giữ chỗ';
  if (tier === 'warm' && f.replies === 0) return 'Nhắn Zalo hỏi lại nhu cầu, gửi lịch trình mẫu';
  if (tier === 'warm') return 'Gửi báo giá phương án phù hợp ngân sách';
  return 'Đưa vào chuỗi email nuôi dưỡng, liên hệ lại sau 2 tuần';
}

export function scoreFacts(model: StoredModel, f: LeadFacts) {
  const probability = predict(model, vectorize(f));
  const tier: Tier = probability >= model.thresholds.hot ? 'hot' : probability >= model.thresholds.warm ? 'warm' : 'cold';
  const value = (f.budget_per_pax ?? (f.destination ? DESTINATIONS[f.destination]?.price : 0) ?? 0) * (f.pax_count ?? 1);
  return {
    probability, score: Math.round(probability * 100), tier,
    expected_revenue: Math.round(probability * value), factors: explain(model, f), next_action: nextAction(f, tier),
  };
}

export function createLeadScoringService(pool: Pool) {
  async function activeModel(demo: boolean) {
    const r = await pool.query('SELECT id,created_at,created_by,algorithm,model,metrics FROM lead_model_runs WHERE is_demo=$1 AND is_active ORDER BY id DESC LIMIT 1', [demo]);
    return r.rows[0] as { id: number; created_at: string; created_by: string; algorithm: string; model: StoredModel; metrics: any } | undefined;
  }

  return {
    activeModel,

    async train(demo: boolean, actor: string, weights: Weights) {
      const snapshots = (await loadLeadFacts(pool, demo, 'training')).filter((f) => f.label !== null);
      const leadIds = [...new Set(snapshots.map((f) => f.lead_id))];
      const report = snapshots.filter((f) => Math.round(f.observed_days) === REPORT_AGE);
      const positives = report.filter((f) => f.label === 1).length;
      if (report.length < MIN_LABELS || positives < 20 || report.length - positives < 20) {
        throw Object.assign(new Error(`Chưa đủ lead đã có kết quả để huấn luyện (có ${report.length} lead, ${positives} lead chốt đơn; cần ít nhất ${MIN_LABELS}).`), { status: 422 });
      }
      // Time-based split by lead: learn from older leads, test on the newest ones.
      // All snapshots of one lead stay on the same side.
      const testLeads = new Set(leadIds.slice(Math.floor(leadIds.length * (1 - TEST_SHARE))));
      const train = snapshots.filter((f) => !testLeads.has(f.lead_id));
      const test = report.filter((f) => testLeads.has(f.lead_id));
      const trainReport = report.filter((f) => !testLeads.has(f.lead_id));
      const fit = (rows: LeadFacts[]) => fitLogistic(rows.map(vectorize), rows.map((f) => f.label!));
      const trial = fit(train);
      const hotCut = quantile(trainReport.map((f) => predict(trial, vectorize(f))), 1 - HOT_SHARE);
      const yTest = test.map((f) => f.label!);
      const modelP = test.map((f) => predict(trial, vectorize(f)));
      const ruleP = test.map((f) => ruleScore(f, weights) / 100);
      const ruleHot = quantile(trainReport.map((f) => ruleScore(f, weights) / 100), 1 - HOT_SHARE);
      // Agreement on the test leads: rule level (report thresholds 70/40) x model level (same shares
      // as in production), with who actually booked; answers "when they disagree, who is right?".
      const trialTrain = trainReport.map((f) => predict(trial, vectorize(f)));
      const warmCut = quantile(trialTrain, 1 - HOT_SHARE - WARM_SHARE);
      const agreement: Record<string, { leads: number; bookings: number }> = {};
      test.forEach((f, i) => {
        const key = `${ruleTier(ruleScore(f, weights))}:${modelP[i] >= hotCut ? 'hot' : modelP[i] >= warmCut ? 'warm' : 'cold'}`;
        const cell = (agreement[key] ??= { leads: 0, bookings: 0 });
        cell.leads += 1; cell.bookings += yTest[i];
      });

      // Deploy a model refitted on every labelled snapshot; report the held-out test.
      const final = fit(snapshots);
      const reportP = report.map((f) => predict(final, vectorize(f)));
      const stored: StoredModel = {
        ...final, features: FEATURES.map((d) => d.key),
        thresholds: { hot: quantile(reportP, 1 - HOT_SHARE), warm: quantile(reportP, 1 - HOT_SHARE - WARM_SHARE) },
        base_rate: positives / report.length,
      };
      const range = (rows: LeadFacts[]) => [rows[0].created_at.slice(0, 10), rows[rows.length - 1].created_at.slice(0, 10)];
      const metrics = {
        dataset: {
          leads: leadIds.length, snapshots: snapshots.length, snapshot_ages: SNAPSHOT_AGES, report_age: REPORT_AGE,
          positives, base_rate: positives / report.length,
          train_leads: leadIds.length - testLeads.size, test_leads: test.length,
          train_period: range(trainReport), test_period: range(test),
        },
        thresholds: stored.thresholds,
        agreement,
        // Per test lead [model probability, rule score, booked], no ids: input of the control-group simulation.
        holdout: test.map((f, i) => [Math.round(modelP[i] * 1e4) / 1e4, Math.round(ruleP[i] * 100), yTest[i]]),
        model: evaluate(modelP, yTest, hotCut),
        rules: evaluate(ruleP, yTest, ruleHot),
        factors: FEATURES.map((d, j) => ({ key: d.key, label: d.label, binary: d.binary, weight: final.weights[j], odds_ratio: oddsRatio(final, j) }))
          .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)),
      };
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        await db.query('UPDATE lead_model_runs SET is_active=false WHERE is_demo=$1 AND is_active', [demo]);
        const run = await db.query<{ id: string }>(
          `INSERT INTO lead_model_runs(created_by,algorithm,snapshot_days,outcome_days,model,metrics,is_active,is_demo)
           VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb,true,$7) RETURNING id`,
          [actor, ALGORITHM, REPORT_AGE, OUTCOME_DAYS, JSON.stringify(stored), JSON.stringify(metrics), demo],
        );
        await db.query('COMMIT');
        const scored = await this.scoreOpenLeads(demo, weights);
        return { run_id: Number(run.rows[0].id), scored, dataset: metrics.dataset, roc_auc: metrics.model.roc_auc, rules_roc_auc: metrics.rules.roc_auc };
      } catch (error) {
        await db.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally { db.release(); }
    },

    async scoreOpenLeads(demo: boolean, weights: Weights) {
      const run = await activeModel(demo);
      if (!run) return 0;
      const open = (await loadLeadFacts(pool, demo, 'current')).filter((f) => f.is_open);
      const rows = open.map((f) => ({ lead_id: f.lead_id, ...scoreFacts(run.model, f), rule_score: ruleScore(f, weights) }));
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        await db.query('DELETE FROM lead_scores WHERE is_demo=$1', [demo]);
        for (let i = 0; i < rows.length; i += 1000) {
          const chunk = rows.slice(i, i + 1000).map((r) => ({ ...r, model_run_id: run.id, factors: r.factors, is_demo: demo }));
          await db.query(`INSERT INTO lead_scores(lead_id,model_run_id,probability,score,tier,expected_revenue,rule_score,factors,next_action,is_demo)
            SELECT lead_id,model_run_id,probability,score,tier,expected_revenue,rule_score,factors,next_action,is_demo
            FROM json_populate_recordset(NULL::lead_scores,$1::json)`, [JSON.stringify(chunk)]);
        }
        await db.query('COMMIT');
      } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
      return rows.length;
    },

    // Re-score one lead right after the CRM records something new about it.
    async rescoreLead(demo: boolean, leadId: number, weights: Weights) {
      const run = await activeModel(demo);
      const [facts] = await loadLeadFacts(pool, demo, 'current', [leadId]);
      if (!run || !facts) return null;
      if (!facts.is_open) { await pool.query('DELETE FROM lead_scores WHERE lead_id=$1', [leadId]); return null; }
      const s = scoreFacts(run.model, facts);
      await pool.query(`INSERT INTO lead_scores(lead_id,model_run_id,probability,score,tier,expected_revenue,rule_score,factors,next_action,is_demo,scored_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,now()) ON CONFLICT(lead_id) DO UPDATE SET model_run_id=EXCLUDED.model_run_id,
        probability=EXCLUDED.probability,score=EXCLUDED.score,tier=EXCLUDED.tier,expected_revenue=EXCLUDED.expected_revenue,
        rule_score=EXCLUDED.rule_score,factors=EXCLUDED.factors,next_action=EXCLUDED.next_action,scored_at=now()`,
        [leadId, run.id, s.probability, s.score, s.tier, s.expected_revenue, ruleScore(facts, weights), JSON.stringify(s.factors), s.next_action, demo]);
      return s;
    },

    async list(demo: boolean, filters: { tier?: string; sale_id?: number | null; q?: string; limit?: number }) {
      const values: unknown[] = [demo], where = ['s.is_demo=$1'];
      if (filters.tier && ['hot', 'warm', 'cold'].includes(filters.tier)) { values.push(filters.tier); where.push(`s.tier=$${values.length}`); }
      if (filters.sale_id) { values.push(filters.sale_id); where.push(`l.sale_id=$${values.length}`); }
      if (filters.q) { values.push(`%${filters.q}%`); where.push(`(l.code ILIKE $${values.length} OR c.name ILIKE $${values.length} OR l.destination ILIKE $${values.length})`); }
      values.push(Math.min(1000, filters.limit ?? 200));
      const rows = await pool.query(`
        SELECT l.id,l.code,l.customer_id,c.name AS customer_name,l.status_title,l.source_name,l.destination,l.pax_count,
          l.budget_per_pax::float,l.travel_month::text,l.created_at,l.sale_name,s.probability::float,s.score,s.tier,
          s.expected_revenue::float,s.rule_score,s.factors,s.next_action,s.scored_at
        FROM lead_scores s JOIN leads l ON l.id=s.lead_id LEFT JOIN customers c ON c.customer_id=l.customer_id
        WHERE ${where.join(' AND ')} ORDER BY s.score DESC,s.expected_revenue DESC NULLS LAST,l.id LIMIT $${values.length}`, values);
      const summary = await pool.query(`
        SELECT s.tier,count(*)::int AS leads,COALESCE(sum(s.expected_revenue),0)::float AS expected_revenue,avg(s.probability)::float AS avg_probability
        FROM lead_scores s JOIN leads l ON l.id=s.lead_id WHERE s.is_demo=$1 ${filters.sale_id ? 'AND l.sale_id=$2' : ''} GROUP BY s.tier`,
        filters.sale_id ? [demo, filters.sale_id] : [demo]);
      return { leads: rows.rows, summary: summary.rows };
    },

    async detail(demo: boolean, leadId: number) {
      const [facts] = await loadLeadFacts(pool, demo, 'current', [leadId]);
      if (!facts) return null;
      const run = await activeModel(demo);
      const stored = await pool.query('SELECT score,tier,probability::float,rule_score,factors,next_action,scored_at FROM lead_scores WHERE lead_id=$1', [leadId]);
      const timeline = await pool.query(`SELECT a.activity_type,a.title,a.created_at,a.sale_name FROM activities a
        JOIN leads l ON l.id=$1 WHERE a.is_demo=$2 AND (a.lead_id=l.id OR (a.lead_id IS NULL AND a.customer_id=l.customer_id AND a.created_at>=l.created_at))
        ORDER BY a.created_at LIMIT 40`, [leadId, demo]);
      return { facts, score: stored.rows[0] ?? (run ? scoreFacts(run.model, facts) : null), timeline: timeline.rows };
    },

    async pipeline(demo: boolean, saleId: number | null) {
      // Each column is capped on its own, so open leads cannot crowd out closed ones.
      const r = await pool.query(`
        SELECT * FROM (
          SELECT l.id,l.code,l.status_title,l.destination,l.pax_count,l.budget_per_pax::float,l.sale_name,c.name AS customer_name,
            l.updated_at,s.score,s.tier,
            count(*) OVER (PARTITION BY l.status_title)::int AS column_total,
            row_number() OVER (PARTITION BY l.status_title ORDER BY s.score DESC NULLS LAST,l.updated_at DESC NULLS LAST,l.id) AS rank
          FROM leads l LEFT JOIN customers c ON c.customer_id=l.customer_id LEFT JOIN lead_scores s ON s.lead_id=l.id
          WHERE l.is_demo=$1 AND ($2::bigint IS NULL OR l.sale_id=$2)
            AND (l.status_title IN ('Chưa tiếp nhận','Đang xử lý') OR COALESCE(l.updated_at,l.created_at)>=now()-interval '30 days')
        ) ranked WHERE rank<=80 ORDER BY rank`, [demo, saleId]);
      return r.rows;
    },
  };
}
