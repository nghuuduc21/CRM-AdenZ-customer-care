// Rule score vs model on the same leads: agreement on the held-out test leads (stored at training
// time, with outcomes) and on today's open leads, plus the open leads where the two disagree most.
import type { Pool } from 'pg';
import { ruleTier, type Weights } from '../scoring/scoring.constants.js';
import { loadLeadFacts } from './lead-scoring.features.js';
import { ruleBreakdown } from './lead-scoring.service.js';

type Tier = 'hot' | 'warm' | 'cold';
interface Factor { key: string; label: string; impact: number }

/** Model factors the rule scorecard also looks at; the rest are what only the model sees. */
const RULE_KEYS = new Set(['no_response', 'touches', 'quote_sent', 'email_opened', 'email_clicked', 'has_phone', 'source_referral', 'source_returning', 'source_paid_ads']);
const LIMIT = 15;

export function createLeadCompare(pool: Pool) {
  return {
    async report(demo: boolean, weights: Weights) {
      const run = await pool.query(`SELECT metrics->'agreement' AS agreement,metrics->'dataset' AS dataset,
          metrics->'model'->'lift' AS model_lift,metrics->'rules'->'lift' AS rule_lift,
          (metrics->'model'->>'roc_auc')::float AS model_auc,(metrics->'rules'->>'roc_auc')::float AS rule_auc
        FROM lead_model_runs WHERE is_demo=$1 AND is_active ORDER BY id DESC LIMIT 1`, [demo]);
      const open = await pool.query<{ id: number; code: string; customer_name: string | null; sale_name: string | null; score: number; tier: Tier; rule_score: number; factors: Factor[] }>(
        `SELECT s.lead_id::int AS id,l.code,c.name AS customer_name,l.sale_name,s.score,s.tier,s.rule_score,s.factors
          FROM lead_scores s JOIN leads l ON l.id=s.lead_id LEFT JOIN customers c ON c.customer_id=l.customer_id
          WHERE s.is_demo=$1 AND s.rule_score IS NOT NULL`, [demo]);

      const cells: Record<string, number> = {};
      for (const r of open.rows) cells[`${ruleTier(r.rule_score)}:${r.tier}`] = (cells[`${ruleTier(r.rule_score)}:${r.tier}`] ?? 0) + 1;

      // Biggest disagreements first: rule says nóng, model does not rate the lead highly; and the reverse.
      const ruleHigh = open.rows.filter((r) => ruleTier(r.rule_score) === 'hot' && r.tier !== 'hot').sort((a, b) => (b.rule_score - b.score) - (a.rule_score - a.score));
      const modelHigh = open.rows.filter((r) => r.tier === 'hot' && ruleTier(r.rule_score) !== 'hot').sort((a, b) => (b.score - b.rule_score) - (a.score - a.rule_score));
      const picked = [...ruleHigh.slice(0, LIMIT), ...modelHigh.slice(0, LIMIT)];
      const facts = new Map((await loadLeadFacts(pool, demo, 'current', picked.map((r) => r.id))).map((f) => [f.lead_id, f]));
      const explain = (r: (typeof open.rows)[number]) => {
        const f = facts.get(r.id);
        return {
          id: r.id, code: r.code, customer_name: r.customer_name, sale_name: r.sale_name, score: r.score, tier: r.tier, rule_score: r.rule_score,
          rule_points: f ? ruleBreakdown(f, weights) : [],
          model_only: r.factors.filter((x) => !RULE_KEYS.has(x.key)).map((x) => ({ label: x.label, impact: x.impact })),
        };
      };
      const row = run.rows[0];
      return {
        test: row ? { agreement: row.agreement ?? null, dataset: row.dataset, model_lift: row.model_lift, rule_lift: row.rule_lift, model_auc: row.model_auc, rule_auc: row.rule_auc } : null,
        open: { cells, total: open.rows.length },
        rule_high: { count: ruleHigh.length, leads: ruleHigh.slice(0, LIMIT).map(explain) },
        model_high: { count: modelHigh.length, leads: modelHigh.slice(0, LIMIT).map(explain) },
      };
    },
  };
}
