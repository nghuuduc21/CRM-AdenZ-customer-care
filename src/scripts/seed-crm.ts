// npm run seed:crm [-- --customers 2600 --seed 20261211]
// Replaces the simulated CRM rows (demo_key "sim-…"), recomputes customer
// insights, trains the lead scoring model and scores the open leads.
import 'dotenv/config';
import { pool } from '../db/pool.js';
import { createSettingsService } from '../modules/settings/settings.service.js';
import { createScoringService } from '../modules/scoring/scoring.service.js';
import { createLeadScoringService } from '../modules/lead-scoring/lead-scoring.service.js';
import type { Weights } from '../modules/scoring/scoring.constants.js';
import { simulateCrm } from './crm-simulator.js';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : undefined;
};

try {
  const client = await pool.connect();
  let counts;
  try {
    await client.query('BEGIN');
    counts = await simulateCrm(client, { customers: arg('customers'), seed: arg('seed') });
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  const settings = await createSettingsService(pool).load();
  const insights = await createScoringService(pool).recompute(settings, new Date(), true);
  const model = await createLeadScoringService(pool).train(true, 'seed:crm', settings.weights as Weights);
  console.log(JSON.stringify({ simulated: counts, customer_insights: insights.scored, model }, null, 2));
} finally {
  await pool.end();
}
