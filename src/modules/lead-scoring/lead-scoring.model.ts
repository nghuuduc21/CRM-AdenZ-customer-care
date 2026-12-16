// Logistic regression (ridge-penalised, fitted by Newton/IRLS on standardised
// features) and the evaluation metrics used in the model card. Pure functions,
// no database access, so they are easy to test and explain.

export interface LogisticModel {
  intercept: number;
  weights: number[]; // on standardised features
  means: number[];
  scales: number[];
}

const sigmoid = (z: number) => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));

export function fitLogistic(X: number[][], y: number[], l2 = 1, iterations = 30): LogisticModel {
  const n = X.length, p = X[0]?.length ?? 0;
  if (!n) throw new Error('Không có dữ liệu huấn luyện.');
  const means = Array.from({ length: p }, (_, j) => X.reduce((s, row) => s + row[j], 0) / n);
  const scales = means.map((m, j) => {
    const sd = Math.sqrt(X.reduce((s, row) => s + (row[j] - m) ** 2, 0) / n);
    return sd > 1e-9 ? sd : 1;
  });
  const Z = X.map((row) => row.map((v, j) => (v - means[j]) / scales[j]));
  const k = p + 1; // index 0 = intercept
  let beta = new Array(k).fill(0);
  const rate = y.reduce((a, b) => a + b, 0) / n;
  beta[0] = Math.log(Math.max(rate, 1e-6) / Math.max(1 - rate, 1e-6));

  for (let it = 0; it < iterations; it++) {
    const grad = new Array(k).fill(0);
    const hess = Array.from({ length: k }, () => new Array(k).fill(0));
    for (let i = 0; i < n; i++) {
      const xi = [1, ...Z[i]];
      const mu = sigmoid(xi.reduce((s, v, j) => s + v * beta[j], 0));
      const w = Math.max(mu * (1 - mu), 1e-9);
      for (let a = 0; a < k; a++) {
        grad[a] += (y[i] - mu) * xi[a];
        for (let b = a; b < k; b++) hess[a][b] += w * xi[a] * xi[b];
      }
    }
    for (let a = 0; a < k; a++) for (let b = 0; b < a; b++) hess[a][b] = hess[b][a];
    for (let a = 1; a < k; a++) { grad[a] -= l2 * beta[a]; hess[a][a] += l2; }
    const step = solve(hess, grad);
    beta = beta.map((b, j) => b + step[j]);
    if (Math.max(...step.map(Math.abs)) < 1e-7) break;
  }
  return { intercept: beta[0], weights: beta.slice(1), means, scales };
}

function solve(A: number[][], b: number[]): number[] {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[pivot][c])) pivot = r;
    [M[c], M[pivot]] = [M[pivot], M[c]];
    const d = M[c][c] || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / d;
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / (row[i] || 1e-12));
}

export function contributions(model: LogisticModel, x: number[]) {
  return x.map((v, j) => model.weights[j] * (v - model.means[j]) / model.scales[j]);
}

export function predict(model: LogisticModel, x: number[]) {
  return sigmoid(model.intercept + contributions(model, x).reduce((a, b) => a + b, 0));
}

// Effect of one unit (or of the flag being on) on the odds of booking.
export const oddsRatio = (model: LogisticModel, j: number) => Math.exp(model.weights[j] / model.scales[j]);

// ---------- metrics ----------

export function rocAuc(scores: number[], y: number[]) {
  const pairs = scores.map((s, i) => [s, y[i]] as const).sort((a, b) => a[0] - b[0]);
  let rankSum = 0, pos = 0;
  for (let i = 0; i < pairs.length;) {
    let j = i;
    while (j < pairs.length && pairs[j][0] === pairs[i][0]) j++;
    const avgRank = (i + j + 1) / 2;
    for (let k = i; k < j; k++) if (pairs[k][1] === 1) { rankSum += avgRank; pos++; }
    i = j;
  }
  const neg = pairs.length - pos;
  return pos && neg ? (rankSum - (pos * (pos + 1)) / 2) / (pos * neg) : null;
}

export function averagePrecision(scores: number[], y: number[]) {
  const order = scores.map((s, i) => [s, y[i]] as const).sort((a, b) => b[0] - a[0]);
  const total = y.reduce((a, b) => a + b, 0);
  if (!total) return null;
  let hits = 0, sum = 0;
  order.forEach(([, label], i) => { if (label) { hits++; sum += hits / (i + 1); } });
  return sum / total;
}

export const brier = (p: number[], y: number[]) => p.reduce((s, v, i) => s + (v - y[i]) ** 2, 0) / p.length;

export function confusion(p: number[], y: number[], threshold: number) {
  let tp = 0, fp = 0, fn = 0, tn = 0;
  p.forEach((v, i) => { if (v >= threshold) y[i] ? tp++ : fp++; else y[i] ? fn++ : tn++; });
  return { tp, fp, fn, tn, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null };
}

// Rank leads by score, cut into ten equal groups, and show how many bookings
// each group holds: the business view of "who should sales call first".
export function liftTable(scores: number[], y: number[], groups = 10) {
  const order = scores.map((s, i) => [s, y[i]] as const).sort((a, b) => b[0] - a[0]);
  const total = y.reduce((a, b) => a + b, 0), base = total / y.length;
  const rows = [];
  let cumulative = 0;
  for (let g = 0; g < groups; g++) {
    const slice = order.slice(Math.floor((g * order.length) / groups), Math.floor(((g + 1) * order.length) / groups));
    const positives = slice.reduce((a, [, l]) => a + l, 0);
    cumulative += positives;
    rows.push({
      group: g + 1, leads: slice.length, bookings: positives,
      rate: slice.length ? positives / slice.length : 0,
      lift: slice.length && base ? positives / slice.length / base : 0,
      captured: total ? cumulative / total : 0,
    });
  }
  return rows;
}

export function calibration(p: number[], y: number[], bins = 5) {
  const order = p.map((v, i) => [v, y[i]] as const).sort((a, b) => a[0] - b[0]);
  return Array.from({ length: bins }, (_, b) => {
    const slice = order.slice(Math.floor((b * order.length) / bins), Math.floor(((b + 1) * order.length) / bins));
    return {
      predicted: slice.reduce((s, [v]) => s + v, 0) / (slice.length || 1),
      actual: slice.reduce((s, [, l]) => s + l, 0) / (slice.length || 1),
      leads: slice.length,
    };
  });
}

export function topShare(scores: number[], y: number[], share: number) {
  const order = scores.map((s, i) => [s, y[i]] as const).sort((a, b) => b[0] - a[0]);
  const top = order.slice(0, Math.max(1, Math.round(order.length * share)));
  const hits = top.reduce((a, [, l]) => a + l, 0), total = y.reduce((a, b) => a + b, 0);
  return { precision: hits / top.length, recall: total ? hits / total : 0 };
}

export const quantile = (values: number[], q: number) => {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
};
