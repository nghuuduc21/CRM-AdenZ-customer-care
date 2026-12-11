import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  averagePrecision, brier, calibration, confusion, fitLogistic, liftTable, oddsRatio, predict, rocAuc, topShare,
} from '../src/modules/lead-scoring/lead-scoring.model.js';
import { factsFromInput } from '../src/modules/lead-scoring/lead-scoring.input.js';
import { FEATURES, vectorize } from '../src/modules/lead-scoring/lead-scoring.features.js';
import { ruleScore, nextAction } from '../src/modules/lead-scoring/lead-scoring.service.js';
import { DEFAULT_WEIGHTS } from '../src/modules/scoring/scoring.constants.js';
import { sourceGroup } from '../src/modules/lead-scoring/lead-scoring.constants.js';

function lcg(seed: number) { let s = seed; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

test('ROC-AUC: perfect, inverted, random-tie and missing class', () => {
  assert.equal(rocAuc([0.9, 0.8, 0.2, 0.1], [1, 1, 0, 0]), 1);
  assert.equal(rocAuc([0.1, 0.2, 0.8, 0.9], [1, 1, 0, 0]), 0);
  assert.equal(rocAuc([0.5, 0.5, 0.5, 0.5], [1, 0, 1, 0]), 0.5);
  assert.equal(rocAuc([0.3, 0.4], [1, 1]), null);
});

test('average precision, Brier and confusion matrix', () => {
  assert.equal(averagePrecision([0.9, 0.8, 0.1], [1, 0, 1]), (1 + 2 / 3) / 2);
  assert.equal(brier([1, 0], [1, 0]), 0);
  assert.equal(brier([0.5, 0.5], [1, 0]), 0.25);
  assert.deepEqual(confusion([0.9, 0.6, 0.4, 0.1], [1, 0, 1, 0], 0.5), { tp: 1, fp: 1, fn: 1, tn: 1, precision: 0.5, recall: 0.5 });
});

test('lift table captures every positive and ranks the best group first', () => {
  const scores = Array.from({ length: 100 }, (_, i) => 1 - i / 100), y = scores.map((s) => (s > 0.8 ? 1 : 0));
  const lift = liftTable(scores, y);
  assert.equal(lift.length, 10);
  assert.equal(lift.at(-1)!.captured, 1);
  assert.equal(lift[0].rate, 1);
  assert.deepEqual(topShare(scores, y, 0.2), { precision: 1, recall: 1 });
  assert.equal(calibration(scores, y).reduce((s, b) => s + b.leads, 0), 100);
});

test('logistic regression recovers known effects on simulated data', () => {
  const rand = lcg(7), X: number[][] = [], y: number[] = [];
  for (let i = 0; i < 6000; i++) {
    const a = rand() < 0.5 ? 1 : 0, b = rand() < 0.3 ? 1 : 0, noise = rand() < 0.5 ? 1 : 0;
    const p = 1 / (1 + Math.exp(-(-1 + 1.2 * a - 0.8 * b)));
    X.push([a, b, noise]); y.push(rand() < p ? 1 : 0);
  }
  const model = fitLogistic(X, y, 0.01);
  assert.ok(Math.abs(Math.log(oddsRatio(model, 0)) - 1.2) < 0.15, 'effect of a');
  assert.ok(Math.abs(Math.log(oddsRatio(model, 1)) + 0.8) < 0.15, 'effect of b');
  assert.ok(Math.abs(Math.log(oddsRatio(model, 2))) < 0.15, 'noise has no effect');
  assert.ok(predict(model, [1, 0, 0]) > predict(model, [0, 1, 0]));
});

test('what-if input is validated and mapped to the model features', () => {
  assert.throws(() => factsFromInput({ source_name: 'TikTok', destination: 'Nhật Bản' }), /source_name/);
  assert.throws(() => factsFromInput({ source_name: 'Website', destination: 'Sao Hỏa' }), /destination/);
  assert.throws(() => factsFromInput({ source_name: 'Website', destination: 'Nhật Bản', pax_count: 0 }), /pax_count/);
  const f = factsFromInput({ source_name: 'Khách cũ giới thiệu', destination: 'Nhật Bản', response_minutes: 10, quote_sent: true, budget_per_pax: 10_000_000 });
  const x = Object.fromEntries(FEATURES.map((d, i) => [d.key, vectorize(f)[i]]));
  assert.equal(x.source_referral, 1);
  assert.equal(x.response_15m, 1);
  assert.equal(x.quote_sent, 1);
  assert.equal(x.budget_low, 1);
  assert.equal(x.no_response, 0);
  assert.equal(factsFromInput({ source_name: 'Website', destination: 'Bali' }).response_minutes, null);
});

test('rule scorecard and next action follow the business rules', () => {
  const fresh = factsFromInput({ source_name: 'Facebook Ads', destination: 'Thái Lan' });
  const engaged = factsFromInput({ source_name: 'Khách cũ giới thiệu', destination: 'Thái Lan', response_minutes: 5, touches: 3, quote_sent: true, email_clicked: true });
  assert.ok(ruleScore(engaged, DEFAULT_WEIGHTS) > ruleScore(fresh, DEFAULT_WEIGHTS));
  assert.ok(ruleScore(engaged, DEFAULT_WEIGHTS) <= 100);
  assert.match(nextAction(fresh, 'hot'), /Gọi ngay/);
  assert.match(nextAction(engaged, 'hot'), /Chốt/);
  assert.equal(sourceGroup('Facebook Ads'), 'paid_ads');
  assert.equal(sourceGroup('Người quen giới thiệu'), 'referral');
});
