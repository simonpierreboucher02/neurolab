#!/usr/bin/env python3
"""
NeuroLab - Prediction (inference) script.

Loads a saved model checkpoint, runs inference on the supplied data,
and writes the predictions as JSON to stdout.

Input (JSON on stdin):
    {
        "checkpoint_path": "path/to/best_model.pt",
        "data_path": "path/to/data.json",
        "device": "auto"          // optional
    }

Output (JSON on stdout):
    {
        "predictions": [[...], ...],
        "num_samples": 500,
        "task": "regression"
    }

For classification tasks the output also includes ``"probabilities"``
containing the softmax scores for each class.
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

        # Load checkpoint
        checkpoint = torch.load(checkpoint_path, map_location="cpu", weights_only=False)
        model_config: Dict[str, Any] = checkpoint["config"]

        # Seed
        set_seed(int(model_config.get("seed", 42)))

        # Device
        device = get_device(config)

        # Task
        task: str = model_config.get("task", "regression").lower()

        # Rebuild model
        model_name: str = model_config.get("model", "mlp").lower()
        model = get_model(model_name, model_config)
        model.load_state_dict(checkpoint["model_state_dict"])
        model = model.to(device)
        model.eval()

        # Load data (only X is required)
        data = load_json_data(data_path)
        X = torch.from_numpy(data["X"]).float().to(device)

        # Batch inference to keep memory bounded
        batch_size = int(config.get("batch_size", 512))
        all_outputs = []

        with torch.no_grad():
            for i in range(0, len(X), batch_size):
                batch = X[i : i + batch_size]
                out = model(batch)
                all_outputs.append(out.cpu())

        outputs = torch.cat(all_outputs, dim=0)

        result: Dict[str, Any] = {
            "num_samples": outputs.shape[0],
            "task": task,
        }

        if task == "classification":
            probabilities = torch.softmax(outputs, dim=-1).numpy()
            predictions = outputs.argmax(dim=-1).numpy()
            result["predictions"] = predictions.tolist()
            result["probabilities"] = probabilities.tolist()
        else:
            predictions = outputs.numpy()
            result["predictions"] = predictions.tolist()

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
