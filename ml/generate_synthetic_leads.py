"""Generate clearly synthetic smoke data to exercise the ML pipeline only."""
from __future__ import annotations

import argparse
import csv
import json
import math
import random
from datetime import date, timedelta
from pathlib import Path

NUMERIC = ["lead_age_days", "prior_leads_count", "prior_completed_orders", "prior_total_spend", "quote_count", "days_since_last_activity", "activities_14d", "activities_30d", "email_opened_30d", "email_clicked_30d", "has_email", "has_phone"]
CATEGORICAL = ["lead_status", "lead_source", "service_category", "quote_status"]
OUTPUT_COLUMNS = ["snapshot_at", "outcome_window_end", "purchased_within_90d", *NUMERIC, *CATEGORICAL, "dataset_origin"]


def sigmoid(value: float) -> float:
    return 1 / (1 + math.exp(-max(-15, min(15, value))))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", default="data/ml/lead_training.csv", help="Demo snapshot CSV exported from the imported workbook")
    parser.add_argument("--output", default="data/ml/smoke/lead_training_synthetic.csv", help="Separate ignored smoke-test dataset")
    parser.add_argument("--rows", type=int, default=10000)
    parser.add_argument("--seed", type=int, default=20261118)
    args = parser.parse_args()
    if args.rows < 200:
        parser.error("--rows must be at least 200 so a temporal holdout can contain both labels")

    source = Path(args.input)
    if not source.is_file():
        parser.error(f"Input snapshot CSV not found: {source}. Run npm run ml:export:lead first.")
    with source.open("r", encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        base = list(reader)
    if not base:
        parser.error("No lead feature rows are available to seed synthetic categories.")
    for column in CATEGORICAL:
        if column not in (reader.fieldnames or []):
            parser.error(f"Input CSV is missing lead feature column {column}.")

    rng = random.Random(args.seed)
    pools = {key: [row.get(key, "").strip() or "(unknown)" for row in base] for key in CATEGORICAL}
    today = date.today()
    first_day = today - timedelta(days=3650)
    last_day = today - timedelta(days=91)
    span = (last_day - first_day).days
    rows: list[dict[str, object]] = []
    for index in range(args.rows):
        status = rng.choice(pools["lead_status"])
        source_name = rng.choice(pools["lead_source"])
        service = rng.choice(pools["service_category"])
        has_email = int(rng.random() < 0.88)
        has_phone = int(rng.random() < 0.86)
        prior_orders = rng.choices([0, 1, 2, 3], weights=[58, 24, 12, 6])[0]
        spend = round(prior_orders * rng.uniform(5_000_000, 55_000_000), 0) if prior_orders else 0
        quote_count = int(rng.random() < (0.68 if "xử lý" in status.casefold() else 0.34))
        activity_14 = rng.choices([0, 1, 2, 3, 4], weights=[38, 30, 18, 10, 4])[0]
        activity_30 = activity_14 + rng.choices([0, 1, 2, 3], weights=[44, 30, 18, 8])[0]
        opened = int(rng.random() < 0.35)
        clicked = int(opened and rng.random() < 0.32)
        idle_days = rng.choices([0, 3, 7, 14, 30, 60, 120], weights=[8, 12, 20, 18, 18, 14, 10])[0]
        quote_status = rng.choice(pools["quote_status"])
        if quote_count and quote_status == "(unknown)":
            quote_status = "Đã gửi báo giá"

        linear_score = -1.55
        linear_score += 0.9 if "xử lý" in status.casefold() else 0
        linear_score -= 1.1 if "hủy" in status.casefold() else 0
        linear_score += 0.62 * quote_count
        linear_score += 0.22 * min(activity_14, 4)
        linear_score += 0.58 * opened + 0.95 * clicked
        linear_score -= 0.65 if idle_days >= 60 else 0
        linear_score += 0.2 * has_email + 0.15 * has_phone + 0.2 * prior_orders
        if "giới thiệu" in source_name.casefold():
            linear_score += 0.25
        purchase_probability = sigmoid(linear_score)
        label = int(rng.random() < purchase_probability)

        snapshot = first_day + timedelta(days=(span * index // max(1, args.rows - 1)))
        rows.append({
            "snapshot_at": snapshot.isoformat(),
            "outcome_window_end": (snapshot + timedelta(days=90)).isoformat(),
            "purchased_within_90d": label,
            "lead_age_days": rng.randint(0, 180),
            "prior_leads_count": rng.choices([0, 1, 2, 3], weights=[60, 24, 11, 5])[0],
            "prior_completed_orders": prior_orders,
            "prior_total_spend": spend,
            "quote_count": quote_count,
            "days_since_last_activity": idle_days,
            "activities_14d": activity_14,
            "activities_30d": activity_30,
            "email_opened_30d": opened,
            "email_clicked_30d": clicked,
            "has_email": has_email,
            "has_phone": has_phone,
            "lead_status": status,
            "lead_source": source_name,
            "service_category": service,
            "quote_status": quote_status,
            "dataset_origin": "synthetic_smoke_only",
        })

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=OUTPUT_COLUMNS)
        writer.writeheader()
        writer.writerows(rows)
    positives = sum(int(row["purchased_within_90d"]) for row in rows)
    print(json.dumps({"output": str(output), "rows": len(rows), "positive_labels": positives, "negative_labels": len(rows) - positives, "origin": "synthetic_smoke_only", "warning": "Metrics from this generated set do not measure real business performance."}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
