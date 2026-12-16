"""Compare lead conversion models on matured, privacy-safe lead snapshots."""
from __future__ import annotations

import argparse
import csv
import json
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, average_precision_score, brier_score_loss, confusion_matrix, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

LABEL = "purchased_within_90d"
SNAPSHOT = "snapshot_at"
NUMERIC = ["lead_age_days", "prior_leads_count", "prior_completed_orders", "prior_total_spend", "quote_count", "days_since_last_activity", "activities_14d", "activities_30d", "email_opened_30d", "email_clicked_30d", "has_email", "has_phone"]
CATEGORICAL = ["lead_status", "lead_source", "service_category", "quote_status"]
REQUIRED = [SNAPSHOT, "outcome_window_end", LABEL, *NUMERIC, *CATEGORICAL]
MIN_ROWS, MIN_CLASS_ROWS, WINDOW_DAYS = 100, 10, 90


def parse_day(value: str, column: str, row_number: int) -> date:
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).date()
    except (TypeError, ValueError) as exc:
        raise ValueError(f"CSV row {row_number}: invalid {column} date {value!r}") from exc


def read_dataset(path: Path, cutoff: date) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    if not path.is_file():
        raise ValueError(f"Training CSV not found: {path}")
    rows: list[dict[str, Any]] = []
    origins: set[str] = set()
    immature = bad_window = 0
    with path.open("r", encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        missing = sorted(set(REQUIRED) - set(reader.fieldnames or []))
        if missing:
            raise ValueError("CSV missing required columns: " + ", ".join(missing))
        for line, raw in enumerate(reader, start=2):
            if raw.get("dataset_origin", "").strip():
                origins.add(raw["dataset_origin"].strip())
            snapshot = parse_day(raw[SNAPSHOT], SNAPSHOT, line)
            end = parse_day(raw["outcome_window_end"], "outcome_window_end", line)
            if end < snapshot + timedelta(days=WINDOW_DAYS):
                bad_window += 1
                continue
            if snapshot + timedelta(days=WINDOW_DAYS) > cutoff or end > cutoff:
                immature += 1
                continue
            try:
                label = int(raw[LABEL])
            except (TypeError, ValueError) as exc:
                raise ValueError(f"CSV row {line}: label must be 0 or 1") from exc
            if label not in (0, 1):
                raise ValueError(f"CSV row {line}: label must be 0 or 1")
            item: dict[str, Any] = {SNAPSHOT: snapshot.isoformat(), LABEL: label}
            for name in NUMERIC:
                value = raw.get(name, "").strip()
                try:
                    item[name] = float(value) if value else np.nan
                except ValueError as exc:
                    raise ValueError(f"CSV row {line}: {name} must be numeric") from exc
            for name in CATEGORICAL:
                item[name] = raw.get(name, "").strip() or "(unknown)"
            rows.append(item)
    rows.sort(key=lambda row: row[SNAPSHOT])
    labels = [row[LABEL] for row in rows]
    audit = {
        "input_rows": len(rows) + immature + bad_window,
        "mature_rows": len(rows),
        "excluded_immature": immature,
        "excluded_invalid_outcome_window": bad_window,
        "positive_labels": int(sum(labels)),
        "negative_labels": len(labels) - int(sum(labels)),
        "positive_rate": round(float(sum(labels) / len(labels)), 4) if labels else 0.0,
        "observation_cutoff": cutoff.isoformat(),
        "label_definition": "A linked successful order falls in the 90 days after snapshot_at.",
        "dataset_origin": sorted(origins) if origins else ["unspecified"],
    }
    return rows, audit


def make_pipeline(tree: bool) -> Pipeline:
    numeric = Pipeline([("impute", SimpleImputer(strategy="median", add_indicator=True)), ("scale", StandardScaler())])
    categorical = Pipeline([("impute", SimpleImputer(strategy="most_frequent")), ("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False))])
    features = ColumnTransformer([("numeric", numeric, NUMERIC), ("categorical", categorical, CATEGORICAL)])
    model = (HistGradientBoostingClassifier(max_iter=150, max_leaf_nodes=15, min_samples_leaf=10, l2_regularization=1.0, class_weight="balanced", random_state=42)
             if tree else LogisticRegression(max_iter=2000, class_weight="balanced", random_state=42))
    return Pipeline([("features", features), ("classifier", model)])


def evaluate(y_true: np.ndarray, probabilities: np.ndarray) -> dict[str, Any]:
    predicted = probabilities >= 0.5
    tn, fp, fn, tp = confusion_matrix(y_true, predicted, labels=[0, 1]).ravel()
    top_count = max(1, int(np.ceil(len(y_true) * 0.2)))
    top_indices = np.argsort(probabilities)[::-1][:top_count]
    positives = int(np.sum(y_true))
    return {
        "roc_auc": float(roc_auc_score(y_true, probabilities)),
        "pr_auc": float(average_precision_score(y_true, probabilities)),
        "brier_score": float(brier_score_loss(y_true, probabilities)),
        "accuracy_at_0_5": float(accuracy_score(y_true, predicted)),
        "f1_at_0_5": float(f1_score(y_true, predicted, zero_division=0)),
        "precision_at_0_5": float(precision_score(y_true, predicted, zero_division=0)),
        "recall_at_0_5": float(recall_score(y_true, predicted, zero_division=0)),
        "confusion_matrix_at_0_5": {"true_negative": int(tn), "false_positive": int(fp), "false_negative": int(fn), "true_positive": int(tp)},
        "precision_at_top_20_percent": float(np.mean(y_true[top_indices])),
        "recall_at_top_20_percent": float(np.sum(y_true[top_indices]) / positives) if positives else 0.0,
        "majority_class_baseline_accuracy": float(max(np.mean(y_true), 1 - np.mean(y_true))),
    }


def run(args: argparse.Namespace) -> int:
    import pandas as pd

    cutoff = date.fromisoformat(args.observation_cutoff) if args.observation_cutoff else date.today()
    rows, audit = read_dataset(Path(args.input), cutoff)
    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    if len(rows) < MIN_ROWS:
        audit.update(status="insufficient_data", minimum_mature_rows=MIN_ROWS)
        (output / "lead_data_audit.json").write_text(json.dumps(audit, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(audit, ensure_ascii=False, indent=2))
        print(f"Need at least {MIN_ROWS} mature snapshots; no model was trained.", file=sys.stderr)
        return 2
    split = int(len(rows) * 0.8)
    test_start = rows[split][SNAPSHOT]
    train = [row for row in rows if row[SNAPSHOT] < test_start]
    test = [row for row in rows if row[SNAPSHOT] >= test_start]
    if not train or not test:
        audit.update(status="invalid_temporal_split", split_date=test_start)
        (output / "lead_data_audit.json").write_text(json.dumps(audit, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(audit, ensure_ascii=False, indent=2))
        print("Could not form non-empty train and test periods; no model was trained.", file=sys.stderr)
        return 2
    train_y = np.array([row[LABEL] for row in train], dtype=int)
    test_y = np.array([row[LABEL] for row in test], dtype=int)
    for name, labels in (("train", train_y), ("test", test_y)):
        counts = np.bincount(labels, minlength=2)
        if int(counts.min()) < MIN_CLASS_ROWS:
            audit.update(status="insufficient_class_balance", temporal_split={"train_rows": len(train), "test_rows": len(test)}, minimum_per_class_per_split=MIN_CLASS_ROWS)
            (output / "lead_data_audit.json").write_text(json.dumps(audit, ensure_ascii=False, indent=2), encoding="utf-8")
            print(json.dumps(audit, ensure_ascii=False, indent=2))
            print(f"Need at least {MIN_CLASS_ROWS} positive and negative labels in {name}; no model was trained.", file=sys.stderr)
            return 2
    feature_names = NUMERIC + CATEGORICAL
    x_train = pd.DataFrame([{key: row[key] for key in feature_names} for row in train])
    x_test = pd.DataFrame([{key: row[key] for key in feature_names} for row in test])
    results: dict[str, Any] = {}
    for name, tree in (("logistic_regression", False), ("hist_gradient_boosting", True)):
        model = make_pipeline(tree)
        model.fit(x_train, train_y)
        probabilities = model.predict_proba(x_test)[:, 1]
        results[name] = {
            "metrics": evaluate(test_y, probabilities),
            "train_rows": len(train), "test_rows": len(test),
            "train_period": [train[0][SNAPSHOT], train[-1][SNAPSHOT]],
            "test_period": [test[0][SNAPSHOT], test[-1][SNAPSHOT]],
        }
        joblib.dump(model, output / f"{name}.joblib")
    audit.update(status="evaluated", results=results, warning="Experimental scores only; calibrate and validate on a later period before exposing probabilities.")
    (output / "lead_model_report.json").write_text(json.dumps(audit, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(audit, ensure_ascii=False, indent=2))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", default="data/ml/lead_training.csv", help="Prepared privacy-safe lead snapshot CSV")
    parser.add_argument("--output", default="data/ml/artifacts", help="Ignored local directory for model files and reports")
    parser.add_argument("--observation-cutoff", help="Latest date with complete order outcomes (YYYY-MM-DD)")
    return run(parser.parse_args())


if __name__ == "__main__":
    raise SystemExit(main())
