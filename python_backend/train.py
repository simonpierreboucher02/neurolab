#!/usr/bin/env python3
"""
NeuroLab - Main training entrypoint.

This script is invoked by the Node.js process via ``child_process.spawn``.
It reads a JSON configuration object from **stdin**, runs a full training
loop, and streams newline-delimited JSON progress objects to **stdout**.

JSON IPC protocol (one object per line on stdout):
    {"type": "epoch",    "epoch": N, "train_loss": ..., "val_loss": ..., "metrics": {...}, "lr": ...}
    {"type": "complete", "best_epoch": N, "best_val_loss": ..., "final_metrics": {...}, "duration": ...}
    {"type": "error",    "message": "..."}

Errors are also written to stderr for debugging.
"""

import copy
import json
import os
import sys
import time
import traceback
from typing import Any, Dict, Optional

import numpy as np
import torch
from torch import nn

# Ensure the package is importable when invoked as a script
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from python_backend.models import get_model
from python_backend.utils.data_utils import (
    create_data_loaders,
    get_device,
    get_loss_function,
    get_optimizer,
    load_json_data,
    set_seed,
)
from python_backend.utils.metrics import compute_metrics


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _emit(obj: Dict[str, Any]) -> None:
    """Write a JSON line to stdout and flush immediately."""
    sys.stdout.write(json.dumps(obj, default=_json_default) + "\n")
    sys.stdout.flush()


def _json_default(o: Any) -> Any:
    """Fallback serialiser for numpy / torch types."""
    if isinstance(o, (np.floating, np.float32, np.float64)):
        return float(o)
    if isinstance(o, (np.integer, np.int32, np.int64)):
        return int(o)
    if isinstance(o, np.ndarray):
        return o.tolist()
    if isinstance(o, torch.Tensor):
        return o.detach().cpu().numpy().tolist()
    raise TypeError(f"Object of type {type(o)} is not JSON serializable")


# ---------------------------------------------------------------------------
# Training loop
# ---------------------------------------------------------------------------

def _train_one_epoch(
    model: nn.Module,
    loader: torch.utils.data.DataLoader,
    criterion: nn.Module,
    optimizer: torch.optim.Optimizer,
    device: torch.device,
    task: str,
) -> float:
    """Run one training epoch and return mean loss."""
    model.train()
    total_loss = 0.0
    n_batches = 0

    for X_batch, y_batch in loader:
        X_batch = X_batch.to(device, non_blocking=True)
        y_batch = y_batch.to(device, non_blocking=True)

        optimizer.zero_grad(set_to_none=True)
        outputs = model(X_batch)

        # Adjust shapes for loss computation
        if task == "classification":
            y_batch = y_batch.long().squeeze(-1)
        else:
            if outputs.shape != y_batch.shape:
                y_batch = y_batch.view_as(outputs)

        loss = criterion(outputs, y_batch)
        loss.backward()

        # Gradient clipping
        nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)

        optimizer.step()

        total_loss += loss.item()
        n_batches += 1

    return total_loss / max(n_batches, 1)


@torch.no_grad()
def _evaluate(
    model: nn.Module,
    loader: torch.utils.data.DataLoader,
    criterion: nn.Module,
    device: torch.device,
    task: str,
) -> tuple:
    """Evaluate the model and return (mean_loss, all_preds, all_targets)."""
    model.eval()
    total_loss = 0.0
    n_batches = 0
    all_preds = []
    all_targets = []

    for X_batch, y_batch in loader:
        X_batch = X_batch.to(device, non_blocking=True)
        y_batch = y_batch.to(device, non_blocking=True)

        outputs = model(X_batch)

        if task == "classification":
            y_for_loss = y_batch.long().squeeze(-1)
        else:
            y_for_loss = y_batch
            if outputs.shape != y_for_loss.shape:
                y_for_loss = y_for_loss.view_as(outputs)

        loss = criterion(outputs, y_for_loss)
        total_loss += loss.item()
        n_batches += 1

        # Collect predictions
        if task == "classification":
            preds = outputs.argmax(dim=-1).cpu().numpy()
            targets = y_batch.cpu().numpy().astype(int).flatten()
        else:
            preds = outputs.cpu().numpy()
            targets = y_batch.cpu().numpy()

        all_preds.append(preds)
        all_targets.append(targets)

    mean_loss = total_loss / max(n_batches, 1)
    all_preds = np.concatenate(all_preds, axis=0)
    all_targets = np.concatenate(all_targets, axis=0)
    return mean_loss, all_preds, all_targets


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main() -> None:
    try:
        # Read config from stdin
        raw = sys.stdin.read()
        config: Dict[str, Any] = json.loads(raw)

        # Seed
        seed = int(config.get("seed", 42))
        set_seed(seed)

        # Device
        device = get_device(config)

        # Task
        task: str = config.get("task", "regression").lower()

        # Load data
        train_data = load_json_data(config["train_data"])
        val_data = load_json_data(config["val_data"]) if config.get("val_data") else None
        test_data = load_json_data(config["test_data"]) if config.get("test_data") else None

        batch_size = int(config.get("batch_size", 32))
        train_loader, val_loader, test_loader = create_data_loaders(
            train_data, val_data, test_data, batch_size,
        )

        # Build model
        model_name: str = config.get("model", "mlp").lower()
        model = get_model(model_name, config)
        model = model.to(device)

        # Optimizer & loss
        optimizer = get_optimizer(model, config)
        criterion = get_loss_function(task, config)

        # Learning-rate scheduler (optional)
        scheduler = None
        scheduler_name = config.get("scheduler", "").lower()
        if scheduler_name == "cosine":
            scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(
                optimizer,
                T_max=int(config.get("epochs", 100)),
                eta_min=float(config.get("min_lr", 1e-6)),
            )
        elif scheduler_name == "plateau":
            scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(
                optimizer,
                mode="min",
                factor=float(config.get("scheduler_factor", 0.5)),
                patience=int(config.get("scheduler_patience", 10)),
                min_lr=float(config.get("min_lr", 1e-6)),
            )
        elif scheduler_name == "step":
            scheduler = torch.optim.lr_scheduler.StepLR(
                optimizer,
                step_size=int(config.get("scheduler_step_size", 30)),
                gamma=float(config.get("scheduler_gamma", 0.1)),
            )

        # Early stopping
        patience = int(config.get("early_stopping_patience", 0))
        best_val_loss = float("inf")
        best_epoch = 0
        epochs_no_improve = 0
        best_state: Optional[Dict[str, Any]] = None
        best_metrics: Dict[str, float] = {}

        epochs = int(config.get("epochs", 100))
        checkpoint_dir = config.get("checkpoint_dir", "checkpoints")
        os.makedirs(checkpoint_dir, exist_ok=True)

        start_time = time.time()

        # ---- Training loop ----
        for epoch in range(1, epochs + 1):
            train_loss = _train_one_epoch(model, train_loader, criterion, optimizer, device, task)

            # Validation
            val_loss: Optional[float] = None
            metrics: Dict[str, float] = {}

            if val_loader is not None:
                val_loss, preds, targets = _evaluate(model, val_loader, criterion, device, task)
                metrics = compute_metrics(targets, preds, task)

            # Current learning rate
            current_lr = optimizer.param_groups[0]["lr"]

            # Emit epoch progress
            epoch_obj: Dict[str, Any] = {
                "type": "epoch",
                "epoch": epoch,
                "train_loss": round(train_loss, 6),
                "lr": current_lr,
            }
            if val_loss is not None:
                epoch_obj["val_loss"] = round(val_loss, 6)
                epoch_obj["metrics"] = {k: round(v, 6) for k, v in metrics.items()}

            _emit(epoch_obj)

            # Scheduler step
            if scheduler is not None:
                if isinstance(scheduler, torch.optim.lr_scheduler.ReduceLROnPlateau):
                    scheduler.step(val_loss if val_loss is not None else train_loss)
                else:
                    scheduler.step()

            # Early stopping tracking
            check_loss = val_loss if val_loss is not None else train_loss
            if check_loss < best_val_loss:
                best_val_loss = check_loss
                best_epoch = epoch
                best_metrics = metrics.copy()
                epochs_no_improve = 0
                best_state = copy.deepcopy(model.state_dict())
            else:
                epochs_no_improve += 1

            if patience > 0 and epochs_no_improve >= patience:
                break

        # ---- Post-training ----
        duration = time.time() - start_time

        # Restore best model
        if best_state is not None:
            model.load_state_dict(best_state)

        # Save checkpoint
        checkpoint_path = os.path.join(checkpoint_dir, "best_model.pt")
        torch.save(
            {
                "model_state_dict": model.state_dict(),
                "config": config,
                "best_epoch": best_epoch,
                "best_val_loss": best_val_loss,
            },
            checkpoint_path,
        )

        # Save training history
        history_path = os.path.join(checkpoint_dir, "training_history.json")
        history = {
            "best_epoch": best_epoch,
            "best_val_loss": best_val_loss,
            "final_metrics": best_metrics,
            "duration": round(duration, 2),
            "config": config,
        }
        with open(history_path, "w") as f:
            json.dump(history, f, indent=2, default=_json_default)

        # Evaluate on test set if available
        final_metrics = best_metrics
        if test_loader is not None:
            _, test_preds, test_targets = _evaluate(model, test_loader, criterion, device, task)
            final_metrics = compute_metrics(test_targets, test_preds, task)

        # Emit completion
        _emit({
            "type": "complete",
            "best_epoch": best_epoch,
            "best_val_loss": round(best_val_loss, 6),
            "final_metrics": {k: round(v, 6) for k, v in final_metrics.items()},
            "duration": round(duration, 2),
            "checkpoint_path": checkpoint_path,
        })

    except Exception as exc:
        _emit({"type": "error", "message": str(exc)})
        traceback.print_exc(file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
