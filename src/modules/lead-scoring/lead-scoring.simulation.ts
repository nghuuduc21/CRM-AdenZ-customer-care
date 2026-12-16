// Simulated control group on the held-out test leads (known outcomes, never seen in training).
// Repeatedly split the leads at random into two equal arms, as a real trial would: the control arm
// calls in the old order (rule score), the treatment arm calls in the model's order; each arm has
// the same calling capacity. Offline only: it shows what the ranking alone would change, not the
// effect of sales behaving differently, which needs a real pilot (see pilotSize).

export type Holdout = [probability: number, ruleScore: number, booked: number][];
export interface ArmResult { capacity: number; control: number; treatment: number; random: number; diff: { mean: number; low: number; high: number }; treatment_wins: number; calls_per_arm: number }

/** Small seeded generator so the report gives the same numbers on every run. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function shuffle<T>(items: T[], random: () => number) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

/** Booking rate among the first `calls` leads of an arm in the given order (ties broken at random by the prior shuffle). */
const hitRate = (arm: Holdout, key: (r: Holdout[number]) => number, calls: number) =>
  [...arm].sort((x, y) => key(y) - key(x)).slice(0, calls).reduce((s, r) => s + r[2], 0) / calls;

const quantile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))]!;

export function simulateArms(rows: Holdout, capacities = [0.1, 0.2, 0.3], rounds = 1000, seed = 2026): ArmResult[] {
  const random = rng(seed);
  const base = rows.reduce((s, r) => s + r[2], 0) / rows.length;
  return capacities.map((capacity) => {
    const half = Math.floor(rows.length / 2), calls = Math.max(1, Math.round(half * capacity));
    let control = 0, treatment = 0, wins = 0;
    const diffs: number[] = [];
    for (let k = 0; k < rounds; k += 1) {
      const mixed = shuffle(rows, random);
      const c = hitRate(mixed.slice(0, half), (r) => r[1], calls), t = hitRate(mixed.slice(half, half * 2), (r) => r[0], calls);
      control += c; treatment += t; diffs.push(t - c); if (t > c) wins += 1;
    }
    diffs.sort((a, b) => a - b);
    return {
      capacity, calls_per_arm: calls, control: control / rounds, treatment: treatment / rounds, random: base,
      diff: { mean: (treatment - control) / rounds, low: quantile(diffs, 0.025), high: quantile(diffs, 0.975) }, treatment_wins: wins / rounds,
    };
  });
}

/**
 * Called leads needed in each arm of a real pilot to detect p1 → p2 (two-sided 5%, power 80%),
 * normal approximation for two proportions.
 */
export function pilotSize(p1: number, p2: number, zAlpha = 1.96, zBeta = 0.8416) {
  if (p1 === p2) return Infinity;
  const bar = (p1 + p2) / 2;
  const n = (zAlpha * Math.sqrt(2 * bar * (1 - bar)) + zBeta * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p1 - p2) ** 2;
  return Math.ceil(n);
}
