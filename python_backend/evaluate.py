#!/usr/bin/env python3
"""
NeuroLab - Model evaluation script.

Loads a saved model checkpoint, runs inference on a provided dataset,
computes task-appropriate metrics, and writes the results as a single
JSON object to stdout.

Input (JSON on stdin):
    {
        "checkpoint_path": "path/to/best_model.pt",
        "data_path": "path/to/data.json",
        "task": "regression" | "classification" | "timeseries",
        "device": "auto"          // optional
    }

Output (JSON on stdout):
    {
        "metrics": { "mse": ..., "rmse": ..., ... },
        "num_samples": 1000,
        "task": "regression"
    }
"""

import json
import os
import sys
import traceback
from typing import Any, Dict

import numpy as np
import torch

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from python_backend.models import get_model
from python_backend.utils.data_utils import get_device, load_json_data, set_seed
from python_backend.utils.metrics import compute_metrics


def _json_default(o: Any) -> Any:
    if isinstance(o, (np.floating, np.float32, np.float64)):
        return float(o)
    if isinstance(o, (np.integer, np.int32, np.int64)):
        return int(o)
    if isinstance(o, np.ndarray):
        return o.tolist()
    raise TypeError(f"Object of type {type(o)} is not JSON serializable")


def main() -> None:
    try:
        raw = sys.stdin.read()
        config: Dict[str, Any] = json.loads(raw)

        checkpoint_path: str = config["checkpoint_path"]
        data_path: str = config["data_path"]
        task: str = config.get("task", "regression").lower()

        # Load checkpoint
        checkpoint = torch.load(checkpoint_path, map_location="cpu", weights_only=False)
        model_config: Dict[str, Any] = checkpoint["config"]

        # Seed
        set_seed(int(model_config.get("seed", 42)))

        # Device
        device = get_device(config)

        # Rebuild model
        model_name: str = model_config.get("model", "mlp").lower()
        model = get_model(model_name, model_config)
        model.load_state_dict(checkpoint["model_state_dict"])
        model = model.to(device)
        model.eval()

        # Load evaluation data
        data = load_json_data(data_path)
        X = torch.from_numpy(data["X"]).float().to(device)
        y = data["y"]

        # Inference
        with torch.no_grad():
            outputs = model(X)

        if task == "classification":
            preds = outputs.argmax(dim=-1).cpu().numpy()
            targets = y.astype(int).flatten()
        else:
            preds = outputs.cpu().numpy()
            targets = y

        # Flatten for metric computation
        preds = preds.flatten()
        targets = targets.flatten()

        metrics = compute_metrics(targets, preds, task)

        result = {
            "metrics": {k: round(v, 6) for k, v in metrics.items()},
            "num_samples": len(targets),
            "task": task,
        }

        sys.stdout.write(json.dumps(result, default=_json_default) + "\n")
        sys.stdout.flush()

    except Exception as exc:
        error = {"error": str(exc)}
        sys.stdout.write(json.dumps(error) + "\n")
        sys.stdout.flush()
        traceback.print_exc(file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
