"""
NeuroLab - Metric computation functions.

Provides metric functions for regression, classification, and timeseries tasks.
All metric functions accept numpy arrays and return float values.
"""

import numpy as np
from typing import Callable, Dict, List


# ---------------------------------------------------------------------------
# Regression metrics
# ---------------------------------------------------------------------------

def mse(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """Mean Squared Error."""
    return float(np.mean((y_true - y_pred) ** 2))


def rmse(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """Root Mean Squared Error."""
    return float(np.sqrt(np.mean((y_true - y_pred) ** 2)))


def mae(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """Mean Absolute Error."""
    return float(np.mean(np.abs(y_true - y_pred)))


def r2(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """R-squared (coefficient of determination)."""
    ss_res = np.sum((y_true - y_pred) ** 2)
    ss_tot = np.sum((y_true - np.mean(y_true)) ** 2)
    if ss_tot == 0.0:
        return 0.0
    return float(1.0 - ss_res / ss_tot)


# ---------------------------------------------------------------------------
# Classification metrics
# ---------------------------------------------------------------------------

def accuracy(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """Classification accuracy. Expects integer class labels."""
    y_true = y_true.astype(int).flatten()
    y_pred = y_pred.astype(int).flatten()
    return float(np.mean(y_true == y_pred))


def precision(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """Macro-averaged precision for multi-class classification."""
    y_true = y_true.astype(int).flatten()
    y_pred = y_pred.astype(int).flatten()
    classes = np.unique(np.concatenate([y_true, y_pred]))
    precisions: List[float] = []
    for c in classes:
        tp = np.sum((y_pred == c) & (y_true == c))
        fp = np.sum((y_pred == c) & (y_true != c))
        if tp + fp == 0:
            precisions.append(0.0)
        else:
            precisions.append(float(tp / (tp + fp)))
    return float(np.mean(precisions)) if precisions else 0.0


def recall(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """Macro-averaged recall for multi-class classification."""
    y_true = y_true.astype(int).flatten()
    y_pred = y_pred.astype(int).flatten()
    classes = np.unique(np.concatenate([y_true, y_pred]))
    recalls: List[float] = []
    for c in classes:
        tp = np.sum((y_pred == c) & (y_true == c))
        fn = np.sum((y_pred != c) & (y_true == c))
        if tp + fn == 0:
            recalls.append(0.0)
        else:
            recalls.append(float(tp / (tp + fn)))
    return float(np.mean(recalls)) if recalls else 0.0


def f1(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """Macro-averaged F1 score for multi-class classification."""
    p = precision(y_true, y_pred)
    r = recall(y_true, y_pred)
    if p + r == 0.0:
        return 0.0
    return float(2.0 * p * r / (p + r))


# ---------------------------------------------------------------------------
# Timeseries metrics
# ---------------------------------------------------------------------------

def mape(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """Mean Absolute Percentage Error. Ignores entries where y_true == 0."""
    mask = y_true != 0.0
    if not np.any(mask):
        return 0.0
    return float(np.mean(np.abs((y_true[mask] - y_pred[mask]) / y_true[mask])) * 100.0)


# ---------------------------------------------------------------------------
# Task-based metric registry
# ---------------------------------------------------------------------------

_TASK_METRICS: Dict[str, List[Callable]] = {
    "regression": [mse, rmse, mae, r2],
    "classification": [accuracy, precision, recall, f1],
    "timeseries": [rmse, mae, mape],
}


def get_metrics_for_task(task: str) -> List[Callable]:
    """Return the list of metric functions appropriate for the given task type.

    Args:
        task: One of 'regression', 'classification', 'timeseries'.

    Returns:
        List of metric callables with signature (y_true, y_pred) -> float.

    Raises:
        ValueError: If *task* is not recognized.
    """
    task = task.lower().strip()
    if task not in _TASK_METRICS:
        raise ValueError(
            f"Unknown task '{task}'. Supported tasks: {list(_TASK_METRICS.keys())}"
        )
    return _TASK_METRICS[task]


def compute_metrics(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    task: str,
) -> Dict[str, float]:
    """Compute all relevant metrics for the specified task.

    Args:
        y_true: Ground-truth values.
        y_pred: Predicted values.
        task: One of 'regression', 'classification', 'timeseries'.

    Returns:
        Dict mapping metric name to computed value.
    """
    metric_fns = get_metrics_for_task(task)
    results: Dict[str, float] = {}
    for fn in metric_fns:
        results[fn.__name__] = fn(y_true, y_pred)
    return results
