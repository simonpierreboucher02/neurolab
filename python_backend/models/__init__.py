"""
NeuroLab - Model registry.

Central registry that maps model names to their classes, plus convenience
factory and listing helpers.
"""

from typing import Any, Dict, List, Type

from torch import nn

from .mlp import MLP
from .lstm_model import LSTMModel
from .transformer_model import TransformerModel
from .rnn_model import RNNModel
from .gru_model import GRUModel
from .cnn_model import CNN1DModel


# ---------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------

MODELS: Dict[str, Type[nn.Module]] = {
    "mlp": MLP,
    "lstm": LSTMModel,
    "transformer": TransformerModel,
    "rnn": RNNModel,
    "gru": GRUModel,
    "cnn": CNN1DModel,
}


def get_model(name: str, config: Dict[str, Any]) -> nn.Module:
    """Instantiate a model by name.

    Args:
        name: One of the keys in :data:`MODELS` (case-insensitive).
        config: Configuration dict forwarded to the model constructor.

    Returns:
        An initialized ``nn.Module`` instance.

    Raises:
        ValueError: If *name* is not in the registry.
    """
    name = name.lower().strip()
    if name not in MODELS:
        raise ValueError(
            f"Unknown model '{name}'. Available models: {list_models()}"
        )
    return MODELS[name](config)


def list_models() -> List[str]:
    """Return a sorted list of all registered model names."""
    return sorted(MODELS.keys())
