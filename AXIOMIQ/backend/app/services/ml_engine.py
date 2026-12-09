"""AXIOMIQ data-science engine (pandas + scikit-learn).

Everything here is pure Python with no database or web code, so it can be
unit-tested directly and reused from notebooks.
"""
from __future__ import annotations

import io
import math
import time
from typing import Any

import numpy as np
import pandas as pd

MAX_TRAIN_ROWS = 50_000


class DataError(ValueError):
    """Raised for problems the user can fix (bad file, wrong column, ...)."""


# ---------------------------------------------------------------------------
# JSON helpers
# ---------------------------------------------------------------------------
def to_jsonable(value: Any) -> Any:
    if isinstance(value, dict):
        return {str(k): to_jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [to_jsonable(v) for v in value]
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating, float)):
        v = float(value)
        return None if math.isnan(v) or math.isinf(v) else round(v, 6)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, (pd.Timestamp,)):
        return value.isoformat()
    if value is pd.NA or value is pd.NaT:
        return None
    return value


# ---------------------------------------------------------------------------
# Loading
# ---------------------------------------------------------------------------
def read_csv(data: bytes) -> pd.DataFrame:
    if not data.strip():
        raise DataError("The file is empty.")
    last_error: Exception | None = None
    for encoding in ("utf-8-sig", "latin-1"):
        for sep in (",", ";", "\t"):
            try:
                df = pd.read_csv(io.BytesIO(data), encoding=encoding, sep=sep, low_memory=False)
            except UnicodeDecodeError as exc:
                last_error = exc
                break  # try next encoding
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                continue
            if df.shape[1] > 1 or sep == "\t":
                df.columns = [str(c).strip() or f"column_{i + 1}" for i, c in enumerate(df.columns)]
                df = df.dropna(how="all")
                if df.empty:
                    raise DataError("The CSV has a header but no data rows.")
                return df
    if last_error:
        raise DataError(f"Could not parse the CSV file: {last_error}")
    raise DataError("Could not detect the CSV delimiter (expected comma, semicolon or tab).")


def to_csv_bytes(df: pd.DataFrame) -> bytes:
    return df.to_csv(index=False).encode("utf-8")


# ---------------------------------------------------------------------------
# Profiling
# ---------------------------------------------------------------------------
def column_kind(s: pd.Series) -> str:
    if pd.api.types.is_bool_dtype(s):
        return "boolean"
    if pd.api.types.is_numeric_dtype(s):
        return "numeric"
    if pd.api.types.is_datetime64_any_dtype(s):
        return "datetime"
    non_null = s.dropna().astype(str)
    if len(non_null) and non_null.str.len().mean() > 40:
        return "text"
    return "categorical"


def iqr_bounds(s: pd.Series) -> tuple[float, float]:
    q1, q3 = s.quantile(0.25), s.quantile(0.75)
    iqr = q3 - q1
    return float(q1 - 1.5 * iqr), float(q3 + 1.5 * iqr)


def count_outliers(s: pd.Series) -> int:
    s = s.dropna()
    if len(s) < 4:
        return 0
    low, high = iqr_bounds(s)
    return int(((s < low) | (s > high)).sum())


def quality_score(df: pd.DataFrame) -> dict:
    """0-100 score: 50% completeness, 25% uniqueness of rows, 25% share of non-outlier numeric values."""
    cells = df.size or 1
    missing = int(df.isna().sum().sum())
    duplicates = int(df.duplicated().sum())
    numeric = df.select_dtypes(include="number")
    numeric_cells = int(numeric.notna().sum().sum()) or 1
    outliers = sum(count_outliers(numeric[c]) for c in numeric.columns)
    completeness = 1 - missing / cells
    uniqueness = 1 - duplicates / max(len(df), 1)
    normality = 1 - outliers / numeric_cells
    score = 100 * (0.5 * completeness + 0.25 * uniqueness + 0.25 * normality)
    return {
        "score": round(score, 1),
        "missing_cells": missing,
        "missing_pct": round(100 * missing / cells, 2),
        "duplicate_rows": duplicates,
        "outlier_values": int(outliers),
        "completeness_pct": round(100 * completeness, 2),
    }


def profile(df: pd.DataFrame, preview_rows: int = 20) -> dict:
    columns = []
    for name in df.columns:
        s = df[name]
        kind = column_kind(s)
        info: dict[str, Any] = {
            "name": name,
            "dtype": str(s.dtype),
            "kind": kind,
            "missing": int(s.isna().sum()),
            "missing_pct": round(100 * s.isna().mean(), 2),
            "unique": int(s.nunique(dropna=True)),
        }
        if kind == "numeric":
            d = s.describe()
            info["stats"] = {
                "mean": d.get("mean"),
                "std": d.get("std"),
                "min": d.get("min"),
                "q1": d.get("25%"),
                "median": d.get("50%"),
                "q3": d.get("75%"),
                "max": d.get("max"),
                "skew": s.skew() if s.notna().sum() > 2 else None,
            }
            info["outliers"] = count_outliers(s)
        else:
            top = s.astype("string").value_counts(dropna=True).head(5)
            info["top_values"] = [{"value": str(k), "count": int(v)} for k, v in top.items()]
        columns.append(info)

    numeric = df.select_dtypes(include="number")
    corr_cols = list(numeric.columns[:15])
    correlation = None
    if len(corr_cols) >= 2:
        m = numeric[corr_cols].corr()
        correlation = {"columns": corr_cols, "matrix": m.values.tolist()}

    warnings = []
    q = quality_score(df)
    if q["duplicate_rows"]:
        warnings.append(f"{q['duplicate_rows']} duplicate rows found.")
    for c in columns:
        if c["missing_pct"] > 30:
            warnings.append(f"Column '{c['name']}' is {c['missing_pct']}% missing.")
        if c["unique"] <= 1:
            warnings.append(f"Column '{c['name']}' is constant and carries no information.")
        if c["kind"] == "categorical" and c["unique"] == len(df) and len(df) > 20:
            warnings.append(f"Column '{c['name']}' looks like an ID (every value is unique).")

    preview = df.head(preview_rows).astype(object).where(df.head(preview_rows).notna(), None)
    return to_jsonable(
        {
            "n_rows": len(df),
            "n_columns": df.shape[1],
            "quality": q,
            "columns": columns,
            "correlation": correlation,
            "warnings": warnings,
            "preview": {"columns": list(map(str, df.columns)), "rows": preview.values.tolist()},
        }
    )


def histogram(df: pd.DataFrame, column: str, bins: int = 20) -> dict:
    if column not in df.columns:
        raise DataError(f"Column '{column}' not found.")
    s = pd.to_numeric(df[column], errors="coerce").dropna()
    if s.empty:
        raise DataError(f"Column '{column}' has no numeric values.")
    counts, edges = np.histogram(s, bins=min(bins, max(1, s.nunique())))
    return to_jsonable({"column": column, "counts": counts.tolist(), "edges": edges.tolist()})


# ---------------------------------------------------------------------------
# Cleaning / preprocessing
# ---------------------------------------------------------------------------
def clean(
    df: pd.DataFrame,
    missing: str = "none",
    drop_duplicates: bool = False,
    scaling: str = "none",
    remove_outliers: bool = False,
    drop_columns: list[str] | None = None,
) -> tuple[pd.DataFrame, list[str]]:
    """Return a cleaned copy of df plus a human-readable log of every change."""
    out = df.copy()
    log: list[str] = []

    if drop_columns:
        present = [c for c in drop_columns if c in out.columns]
        out = out.drop(columns=present)
        if present:
            log.append(f"Dropped columns: {', '.join(present)}.")

    if drop_duplicates:
        before = len(out)
        out = out.drop_duplicates().reset_index(drop=True)
        log.append(f"Removed {before - len(out)} duplicate rows.")

    numeric_cols = list(out.select_dtypes(include="number").columns)
    other_cols = [c for c in out.columns if c not in numeric_cols]

    if missing == "drop":
        before = len(out)
        out = out.dropna().reset_index(drop=True)
        log.append(f"Removed {before - len(out)} rows containing missing values.")
    elif missing in ("mean", "median", "mode"):
        filled = 0
        for c in numeric_cols:
            n = int(out[c].isna().sum())
            if n:
                if missing == "mode":
                    value = out[c].mode(dropna=True)
                    value = value.iloc[0] if len(value) else 0
                else:
                    value = out[c].mean() if missing == "mean" else out[c].median()
                out[c] = out[c].fillna(value)
                filled += n
        for c in other_cols:
            n = int(out[c].isna().sum())
            if n:
                mode = out[c].mode(dropna=True)
                if len(mode):
                    out[c] = out[c].fillna(mode.iloc[0])
                    filled += n
        log.append(f"Filled {filled} missing cells (numeric: {missing}, text: most frequent value).")

    if remove_outliers and numeric_cols:
        mask = pd.Series(True, index=out.index)
        for c in numeric_cols:
            s = out[c]
            if s.notna().sum() >= 4:
                low, high = iqr_bounds(s.dropna())
                mask &= s.isna() | s.between(low, high)
        removed = int((~mask).sum())
        out = out[mask].reset_index(drop=True)
        log.append(f"Removed {removed} rows with IQR outliers.")

    if scaling in ("minmax", "zscore"):
        for c in numeric_cols:
            s = out[c].astype(float)
            if scaling == "minmax":
                rng = s.max() - s.min()
                out[c] = 0.0 if rng == 0 else (s - s.min()) / rng
            else:
                sd = s.std(ddof=0)
                out[c] = 0.0 if sd == 0 else (s - s.mean()) / sd
        log.append(f"Applied {'Min-Max' if scaling == 'minmax' else 'Z-score'} scaling to {len(numeric_cols)} numeric columns.")

    if not log:
        log.append("No changes were requested.")
    return out, log


# ---------------------------------------------------------------------------
# DataGuard validation
# ---------------------------------------------------------------------------
def validate(df: pd.DataFrame, rules: list[dict] | None = None) -> dict:
    findings: list[dict] = []
    recommendations: list[str] = []

    def add(severity: str, column: str, issue: str, detail: str) -> None:
        findings.append({"severity": severity, "column": column, "issue": issue, "detail": detail})

    dup = int(df.duplicated().sum())
    if dup:
        add("medium", "(all)", "Duplicate rows", f"{dup} rows are exact duplicates.")
        recommendations.append("Remove duplicate rows before training a model.")

    outlier_total = 0
    for c in df.columns:
        s = df[c]
        miss = float(s.isna().mean())
        if miss > 0:
            sev = "high" if miss > 0.3 else "medium" if miss > 0.05 else "low"
            add(sev, c, "Missing values", f"{int(s.isna().sum())} missing ({miss:.1%}).")
        if s.nunique(dropna=True) <= 1:
            add("medium", c, "Constant column", "Only one distinct value; drop it.")
        if pd.api.types.is_numeric_dtype(s):
            n_out = count_outliers(s)
            outlier_total += n_out
            if n_out:
                add("low", c, "Outliers (IQR)", f"{n_out} values outside 1.5×IQR.")
        else:
            as_num = pd.to_numeric(s.dropna(), errors="coerce")
            share = float(as_num.notna().mean()) if len(as_num) else 0.0
            if 0.6 <= share < 1.0:
                bad = s.dropna()[as_num.isna()].astype(str).unique()[:5]
                add("high", c, "Mixed data types",
                    f"{share:.0%} of values are numbers, but some are not (e.g. {', '.join(bad)}).")
                recommendations.append(f"Fix the non-numeric entries in '{c}' so it can be used as a number.")

    violations = 0
    for rule in rules or []:
        col = rule.get("column")
        if col not in df.columns:
            add("medium", str(col), "Rule skipped", "Column not found.")
            continue
        s = pd.to_numeric(df[col], errors="coerce")
        bad = pd.Series(False, index=s.index)
        if rule.get("min") is not None:
            bad |= s < float(rule["min"])
        if rule.get("max") is not None:
            bad |= s > float(rule["max"])
        n = int(bad.sum())
        violations += n
        if n:
            add("high", col, "Rule violation",
                f"{n} values outside [{rule.get('min', '−∞')}, {rule.get('max', '∞')}].")

    if any(f["issue"] == "Missing values" for f in findings):
        recommendations.append("Impute missing numeric values with the median (robust to outliers) "
                               "and categorical values with the mode, or drop columns that are >30% missing.")
    if outlier_total:
        recommendations.append("Inspect outliers: keep genuine extreme values, correct data-entry errors, "
                               "or use robust models such as tree ensembles.")
    if violations:
        recommendations.append("Correct or remove rows that break your validation rules.")
    if not findings:
        recommendations.append("No problems detected — the dataset is ready for analysis.")

    order = {"high": 0, "medium": 1, "low": 2}
    findings.sort(key=lambda f: order[f["severity"]])
    q = quality_score(df)
    return to_jsonable(
        {
            "quality": q,
            "total_issues": len(findings),
            "outliers": outlier_total,
            "rule_violations": violations,
            "findings": findings,
            "recommendations": list(dict.fromkeys(recommendations)),
        }
    )


# ---------------------------------------------------------------------------
# Feature ranking
# ---------------------------------------------------------------------------
def _usable_features(df: pd.DataFrame, target: str | None) -> list[str]:
    feats = []
    for c in df.columns:
        if c == target:
            continue
        s = df[c]
        kind = column_kind(s)
        if kind in ("datetime", "text"):
            continue
        if kind == "categorical" and s.nunique() > 0.9 * len(df) and len(df) > 20:
            continue  # ID-like
        if s.nunique(dropna=True) <= 1:
            continue
        feats.append(c)
    return feats


def infer_task(y: pd.Series) -> str:
    if not pd.api.types.is_numeric_dtype(y) or pd.api.types.is_bool_dtype(y):
        return "classification"
    n_unique = y.nunique(dropna=True)
    is_integer = bool(np.all(np.mod(y.dropna(), 1) == 0))
    if is_integer and (n_unique <= 10 or (n_unique <= 20 and n_unique / max(len(y), 1) < 0.05)):
        return "classification"
    return "regression"


def rank_features(df: pd.DataFrame, target: str | None = None) -> dict:
    from sklearn.feature_selection import mutual_info_classif, mutual_info_regression

    rows = []
    numeric = df.select_dtypes(include="number")
    for c in numeric.columns:
        if c == target:
            continue
        s = numeric[c].dropna()
        if len(s) < 2:
            continue
        mean = s.mean()
        rows.append({
            "feature": c,
            "variance": s.var(),
            "cv": (s.std() / abs(mean)) if mean else None,
        })

    method = "variance"
    if target:
        if target not in df.columns:
            raise DataError(f"Target column '{target}' not found.")
        data = df.dropna(subset=[target])
        feats = _usable_features(data, target)
        if not feats:
            raise DataError("No usable feature columns were found.")
        X = data[feats].copy()
        discrete = []
        for c in feats:
            if pd.api.types.is_numeric_dtype(X[c]):
                X[c] = X[c].fillna(X[c].median())
                discrete.append(False)
            else:
                X[c] = X[c].astype("string").fillna("missing").astype("category").cat.codes
                discrete.append(True)
        y = data[target]
        task = infer_task(y)
        if task == "classification":
            mi = mutual_info_classif(X, y.astype(str), discrete_features=discrete, random_state=42)
        else:
            mi = mutual_info_regression(X, y.astype(float), discrete_features=discrete, random_state=42)
        by_name = {r["feature"]: r for r in rows}
        rows = []
        for c, score in zip(feats, mi):
            r = by_name.get(c, {"feature": c, "variance": None, "cv": None})
            r["mutual_information"] = score
            if pd.api.types.is_numeric_dtype(data[c]) and pd.api.types.is_numeric_dtype(y):
                r["correlation_with_target"] = data[c].corr(y.astype(float))
            rows.append(r)
        rows.sort(key=lambda r: r["mutual_information"], reverse=True)
        method = f"mutual information with '{target}' ({task})"
    else:
        rows.sort(key=lambda r: r["variance"], reverse=True)
    return to_jsonable({"method": method, "features": rows})


# ---------------------------------------------------------------------------
# Model training
# ---------------------------------------------------------------------------
CLASSIFIERS = {
    "logistic_regression": "Logistic Regression",
    "decision_tree": "Decision Tree",
    "random_forest": "Random Forest",
    "gradient_boosting": "Gradient Boosting",
    "svm": "Support Vector Machine",
    "knn": "K-Nearest Neighbors",
    "naive_bayes": "Gaussian Naive Bayes",
    "mlp": "Neural Network (MLP)",
}
REGRESSORS = {
    "linear_regression": "Linear Regression",
    "ridge": "Ridge Regression",
    "decision_tree": "Decision Tree",
    "random_forest": "Random Forest",
    "gradient_boosting": "Gradient Boosting",
    "svm": "Support Vector Regression",
    "knn": "K-Nearest Neighbors",
    "mlp": "Neural Network (MLP)",
}


def _make_estimator(task: str, model: str):
    from sklearn import ensemble, linear_model, naive_bayes, neighbors, neural_network, svm, tree

    if task == "classification":
        factories = {
            "logistic_regression": lambda: linear_model.LogisticRegression(max_iter=2000),
            "decision_tree": lambda: tree.DecisionTreeClassifier(max_depth=8, random_state=42),
            "random_forest": lambda: ensemble.RandomForestClassifier(n_estimators=200, random_state=42, n_jobs=-1),
            "gradient_boosting": lambda: ensemble.HistGradientBoostingClassifier(random_state=42),
            "svm": lambda: svm.SVC(kernel="rbf", random_state=42),
            "knn": lambda: neighbors.KNeighborsClassifier(n_neighbors=5),
            "naive_bayes": lambda: naive_bayes.GaussianNB(),
            "mlp": lambda: neural_network.MLPClassifier(hidden_layer_sizes=(64, 32), max_iter=1000,
                                                         random_state=42),
        }
    else:
        factories = {
            "linear_regression": lambda: linear_model.LinearRegression(),
            "ridge": lambda: linear_model.Ridge(alpha=1.0),
            "decision_tree": lambda: tree.DecisionTreeRegressor(max_depth=8, random_state=42),
            "random_forest": lambda: ensemble.RandomForestRegressor(n_estimators=200, random_state=42, n_jobs=-1),
            "gradient_boosting": lambda: ensemble.HistGradientBoostingRegressor(random_state=42),
            "svm": lambda: svm.SVR(kernel="rbf"),
            "knn": lambda: neighbors.KNeighborsRegressor(n_neighbors=5),
            "mlp": lambda: neural_network.MLPRegressor(hidden_layer_sizes=(64, 32), max_iter=1500,
                                                        random_state=42),
        }
    if model not in factories:
        raise DataError(f"Model '{model}' is not available for {task}. Choose one of: {', '.join(factories)}.")
    return factories[model]()


def train_model(
    df: pd.DataFrame,
    target: str,
    model: str = "random_forest",
    task: str = "auto",
    test_size: int = 25,
    random_state: int = 42,
    exclude: list[str] | None = None,
) -> dict:
    from sklearn import metrics as M
    from sklearn.compose import ColumnTransformer
    from sklearn.dummy import DummyClassifier, DummyRegressor
    from sklearn.impute import SimpleImputer
    from sklearn.inspection import permutation_importance
    from sklearn.model_selection import train_test_split
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import OneHotEncoder, StandardScaler

    import warnings

    from sklearn.exceptions import ConvergenceWarning

    warnings.filterwarnings("ignore", category=ConvergenceWarning)
    started = time.perf_counter()
    if target not in df.columns:
        raise DataError(f"Target column '{target}' not found.")
    if not 10 <= test_size <= 50:
        raise DataError("Test size must be between 10% and 50%.")

    data = df.dropna(subset=[target])
    if len(data) > MAX_TRAIN_ROWS:
        data = data.sample(MAX_TRAIN_ROWS, random_state=random_state)
    if len(data) < 20:
        raise DataError("At least 20 rows with a target value are needed to train a model.")

    y = data[target]
    task = infer_task(y) if task == "auto" else task
    if task not in ("classification", "regression"):
        raise DataError("Task must be 'classification', 'regression' or 'auto'.")
    if task == "regression" and not pd.api.types.is_numeric_dtype(y):
        raise DataError(f"'{target}' is not numeric, so regression is not possible. Use classification.")
    if task == "classification":
        y = y.astype(str)
        if y.nunique() < 2:
            raise DataError("The target needs at least two different classes.")
        if y.nunique() > 50:
            raise DataError("The target has more than 50 classes; did you mean regression?")

    features = [f for f in _usable_features(data, target) if f not in set(exclude or [])]
    if not features:
        raise DataError("No usable feature columns were found.")
    X = data[features]
    num_cols = [c for c in features if pd.api.types.is_numeric_dtype(X[c])]
    cat_cols = [c for c in features if c not in num_cols]

    pre = ColumnTransformer(
        [
            ("num", Pipeline([("impute", SimpleImputer(strategy="median")), ("scale", StandardScaler())]), num_cols),
            ("cat", Pipeline([
                ("impute", SimpleImputer(strategy="most_frequent")),
                ("onehot", OneHotEncoder(handle_unknown="ignore", max_categories=20, sparse_output=False)),
            ]), cat_cols),
        ]
    )
    pipe = Pipeline([("preprocess", pre), ("model", _make_estimator(task, model))])

    stratify = y if task == "classification" and y.value_counts().min() >= 2 else None
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size / 100, random_state=random_state, stratify=stratify
    )
    pipe.fit(X_train, y_train)
    pred = pipe.predict(X_test)

    result: dict[str, Any] = {
        "task": task,
        "model": model,
        "model_label": (CLASSIFIERS if task == "classification" else REGRESSORS).get(model, model),
        "target": target,
        "features": features,
        "n_train": len(X_train),
        "n_test": len(X_test),
    }

    if task == "classification":
        labels = sorted(y.unique().tolist())
        baseline = DummyClassifier(strategy="most_frequent").fit(X_train, y_train).score(X_test, y_test)
        result["metrics"] = {
            "accuracy": M.accuracy_score(y_test, pred),
            "precision_macro": M.precision_score(y_test, pred, average="macro", zero_division=0),
            "recall_macro": M.recall_score(y_test, pred, average="macro", zero_division=0),
            "f1_macro": M.f1_score(y_test, pred, average="macro", zero_division=0),
            "baseline_accuracy": baseline,
        }
        result["confusion_matrix"] = {
            "labels": labels,
            "matrix": M.confusion_matrix(y_test, pred, labels=labels).tolist(),
        }
        scoring = "accuracy"
    else:
        baseline_pred = DummyRegressor().fit(X_train, y_train).predict(X_test)
        result["metrics"] = {
            "r2": M.r2_score(y_test, pred),
            "mae": M.mean_absolute_error(y_test, pred),
            "rmse": float(np.sqrt(M.mean_squared_error(y_test, pred))),
            "baseline_mae": M.mean_absolute_error(y_test, baseline_pred),
        }
        scoring = "r2"

    # Model-agnostic explainability: permutation importance on the original columns.
    sample = min(len(X_test), 2000)
    pi = permutation_importance(
        pipe, X_test.iloc[:sample], y_test.iloc[:sample], n_repeats=5, random_state=random_state, scoring=scoring
    )
    importance = sorted(
        ({"feature": f, "importance": m, "std": s} for f, m, s in zip(features, pi.importances_mean, pi.importances_std)),
        key=lambda r: r["importance"],
        reverse=True,
    )
    result["feature_importance"] = importance[:20]

    warnings_out: list[str] = []
    positive = [r["importance"] for r in importance if r["importance"] > 0]
    main = result["metrics"].get("accuracy", result["metrics"].get("r2", 0))
    if positive and main >= 0.98 and importance[0]["importance"] / sum(positive) > 0.6:
        warnings_out.append(
            f"Possible target leakage: '{importance[0]['feature']}' alone explains most of the performance and the "
            f"score is almost perfect. If this column is derived from '{target}', exclude it and retrain."
        )
    if task == "classification" and result["metrics"]["accuracy"] <= result["metrics"]["baseline_accuracy"]:
        warnings_out.append("The model is no better than always predicting the most frequent class.")
    result["warnings"] = warnings_out
    result["sample_predictions"] = [
        {"actual": a, "predicted": p} for a, p in zip(y_test.iloc[:10].tolist(), list(pred[:10]))
    ]
    result["training_seconds"] = time.perf_counter() - started
    return to_jsonable(result)


def evaluate_lists(actual: list[str], predicted: list[str]) -> dict:
    """Evaluate two lists of labels/values typed by the user (Research Workspace)."""
    if len(actual) != len(predicted) or not actual:
        raise DataError("Actual and predicted lists must be non-empty and the same length.")
    try:
        a = np.array([float(v) for v in actual])
        p = np.array([float(v) for v in predicted])
        err = a - p
        ss_tot = float(((a - a.mean()) ** 2).sum())
        return to_jsonable({
            "type": "regression",
            "mae": np.abs(err).mean(),
            "rmse": math.sqrt((err**2).mean()),
            "r2": 1 - float((err**2).sum()) / ss_tot if ss_tot else None,
        })
    except ValueError:
        from sklearn import metrics as M

        return to_jsonable({
            "type": "classification",
            "accuracy": M.accuracy_score(actual, predicted),
            "precision_macro": M.precision_score(actual, predicted, average="macro", zero_division=0),
            "recall_macro": M.recall_score(actual, predicted, average="macro", zero_division=0),
            "f1_macro": M.f1_score(actual, predicted, average="macro", zero_division=0),
        })


def model_catalogue() -> dict:
    return {"classification": CLASSIFIERS, "regression": REGRESSORS}
