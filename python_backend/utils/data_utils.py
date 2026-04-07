"""
NeuroLab - Data utilities.

Handles loading JSON-encoded data arrays, building PyTorch DataLoaders,
and constructing loss functions / optimizers from configuration dicts.
"""

import json
from typing import Any, Dict, Optional, Tuple

import numpy as np
import torch
from torch import nn, optim
from torch.utils.data import DataLoader, TensorDataset


# ---------------------------------------------------------------------------
# Data loading
# ---------------------------------------------------------------------------

def load_json_data(path: str) -> Dict[str, np.ndarray]:
    """Load data arrays from a JSON file.

    Expected JSON structure::

        {
            "X": [[...], ...],       # feature matrix
            "y": [[...], ...] or [...],  # target vector / matrix
        }

    Additional keys (e.g. ``X_seq``, ``metadata``) are preserved as-is and
    converted to ``np.ndarray`` when they are lists.

    Args:
        path: Path to the JSON file.

    Returns:
        Dict mapping keys to numpy arrays.
    """
    with open(path, "r") as f:
        raw: Dict[str, Any] = json.load(f)

    result: Dict[str, np.ndarray] = {}
    for key, value in raw.items():
        if isinstance(value, list):
            result[key] = np.array(value, dtype=np.float32)
        else:
            result[key] = np.array(value, dtype=np.float32)
    return result


def create_data_loaders(
    train_data: Dict[str, np.ndarray],
    val_data: Optional[Dict[str, np.ndarray]],
    test_data: Optional[Dict[str, np.ndarray]],
    batch_size: int,
    shuffle_train: bool = True,
) -> Tuple[DataLoader, Optional[DataLoader], Optional[DataLoader]]:
    """Create PyTorch DataLoaders from numpy data dicts.

    Each data dict is expected to contain ``"X"`` and ``"y"`` keys.

    Args:
        train_data: Training split.
        val_data: Validation split (may be *None*).
        test_data: Test split (may be *None*).
        batch_size: Mini-batch size.
        shuffle_train: Whether to shuffle training batches each epoch.

    Returns:
        Tuple of (train_loader, val_loader | None, test_loader | None).
    """
    def _make_loader(
        data: Dict[str, np.ndarray],
        shuffle: bool,
    ) -> DataLoader:
        X = torch.from_numpy(data["X"]).float()
        y = torch.from_numpy(data["y"]).float()
        dataset = TensorDataset(X, y)
        return DataLoader(
            dataset,
            batch_size=batch_size,
            shuffle=shuffle,
            drop_last=False,
            pin_memory=torch.cuda.is_available(),
        )

    train_loader = _make_loader(train_data, shuffle=shuffle_train)

    val_loader: Optional[DataLoader] = None
    if val_data is not None:
        val_loader = _make_loader(val_data, shuffle=False)

    test_loader: Optional[DataLoader] = None
    if test_data is not None:
        test_loader = _make_loader(test_data, shuffle=False)

    return train_loader, val_loader, test_loader


# ---------------------------------------------------------------------------
# Loss functions
# ---------------------------------------------------------------------------

def get_loss_function(task: str, config: Dict[str, Any]) -> nn.Module:
    """Return the appropriate loss function for the task type.

    Supported tasks:
        - ``regression``  -> MSELoss (or HuberLoss if specified in config)
        - ``classification`` -> CrossEntropyLoss
        - ``timeseries``  -> MSELoss

    Args:
        task: One of 'regression', 'classification', 'timeseries'.
        config: Full training configuration dict. May contain ``loss`` key to
                override the default.

    Returns:
        A PyTorch loss module.
    """
    loss_name = config.get("loss", "").lower()
    task = task.lower().strip()

    if loss_name:
        return _build_loss_by_name(loss_name)

    # Defaults per task
    if task == "regression":
        return nn.MSELoss()
    elif task == "classification":
        return nn.CrossEntropyLoss()
    elif task == "timeseries":
        return nn.MSELoss()
    else:
        raise ValueError(f"Unknown task '{task}'. Use regression/classification/timeseries.")


def _build_loss_by_name(name: str) -> nn.Module:
    """Construct a loss module by string name."""
    registry = {
        "mse": nn.MSELoss,
        "l1": nn.L1Loss,
        "mae": nn.L1Loss,
        "huber": nn.HuberLoss,
        "smooth_l1": nn.SmoothL1Loss,
        "cross_entropy": nn.CrossEntropyLoss,
        "bce": nn.BCELoss,
        "bce_with_logits": nn.BCEWithLogitsLoss,
    }
    name = name.lower().strip()
    if name not in registry:
        raise ValueError(
            f"Unknown loss '{name}'. Supported: {list(registry.keys())}"
        )
    return registry[name]()


# ---------------------------------------------------------------------------
# Optimizers
# ---------------------------------------------------------------------------

def get_optimizer(model: nn.Module, config: Dict[str, Any]) -> optim.Optimizer:
    """Build an optimizer from configuration.

    Config keys:
        - ``optimizer`` (str): adam | adamw | sgd | rmsprop  (default: adam)
        - ``learning_rate`` (float): initial LR (default: 1e-3)
        - ``weight_decay`` (float): L2 penalty (default: 0)
        - ``momentum`` (float): for SGD / RMSprop (default: 0.9)

    Args:
        model: The neural network whose parameters will be optimized.
        config: Full training configuration dict.

    Returns:
        A PyTorch Optimizer instance.
    """
    name = config.get("optimizer", "adam").lower().strip()
    lr = float(config.get("learning_rate", 1e-3))
    weight_decay = float(config.get("weight_decay", 0.0))
    momentum = float(config.get("momentum", 0.9))

    if name == "adam":
        return optim.Adam(model.parameters(), lr=lr, weight_decay=weight_decay)
    elif name == "adamw":
        return optim.AdamW(model.parameters(), lr=lr, weight_decay=weight_decay)
    elif name == "sgd":
        return optim.SGD(
            model.parameters(), lr=lr, weight_decay=weight_decay, momentum=momentum,
        )
    elif name == "rmsprop":
        return optim.RMSprop(
            model.parameters(), lr=lr, weight_decay=weight_decay, momentum=momentum,
        )
    else:
        raise ValueError(
            f"Unknown optimizer '{name}'. Supported: adam, adamw, sgd, rmsprop."
        )


# ---------------------------------------------------------------------------
# Device helpers
# ---------------------------------------------------------------------------

def get_device(config: Dict[str, Any]) -> torch.device:
    """Determine the best available device, respecting user preference.

    Config key ``device`` may be ``"cpu"``, ``"cuda"``, ``"mps"``, or
    ``"auto"`` (default).  When ``"auto"``, the priority order is
    cuda > mps > cpu.
    """
    requested = config.get("device", "auto").lower().strip()

    if requested == "auto":
        if torch.cuda.is_available():
            return torch.device("cuda")
        elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            return torch.device("mps")
        else:
            return torch.device("cpu")

    if requested == "cuda" and not torch.cuda.is_available():
        raise RuntimeError("CUDA requested but not available on this system.")
    if requested == "mps":
        if not (hasattr(torch.backends, "mps") and torch.backends.mps.is_available()):
            raise RuntimeError("MPS requested but not available on this system.")

    return torch.device(requested)


def set_seed(seed: int) -> None:
    """Set random seeds for reproducibility across all relevant libraries."""
    import random
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)
    # Deterministic behaviour (may reduce performance)
    torch.backends.cudnn.deterministic = True
    torch.backends.cudnn.benchmark = False
