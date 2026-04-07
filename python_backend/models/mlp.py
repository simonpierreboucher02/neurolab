"""
NeuroLab - Multi-Layer Perceptron (feedforward) model.

Supports configurable depth, width, dropout, activation, and task mode
(regression with linear output or classification with softmax).
"""

from typing import Any, Dict, List, Optional

import torch
from torch import nn


_ACTIVATIONS = {
    "relu": nn.ReLU,
    "gelu": nn.GELU,
    "silu": nn.SiLU,
    "tanh": nn.Tanh,
    "leaky_relu": nn.LeakyReLU,
    "elu": nn.ELU,
}


class MLP(nn.Module):
    """Configurable Multi-Layer Perceptron.

    Config keys:
        input_size (int):           Number of input features.
        output_size (int):          Number of output units.
        hidden_sizes (list[int]):   Widths per hidden layer.  Default [128, 64].
        dropout (float):            Dropout rate applied after each hidden layer.
                                    Default 0.0.
        activation (str):           Activation function name.  Default 'relu'.
        task (str):                 'regression' | 'classification'.
                                    Controls the final activation.
        batch_norm (bool):          Whether to apply batch normalization.
                                    Default False.
    """

    def __init__(self, config: Dict[str, Any]) -> None:
        super().__init__()

        self.input_size: int = config["input_size"]
        self.output_size: int = config["output_size"]
        self.task: str = config.get("task", "regression").lower()

        hidden_sizes: List[int] = config.get("hidden_sizes", [128, 64])
        dropout: float = float(config.get("dropout", 0.0))
        activation_name: str = config.get("activation", "relu").lower()
        use_bn: bool = config.get("batch_norm", False)

        if activation_name not in _ACTIVATIONS:
            raise ValueError(
                f"Unknown activation '{activation_name}'. "
                f"Supported: {list(_ACTIVATIONS.keys())}"
            )
        activation_cls = _ACTIVATIONS[activation_name]

        # Build layer list
        layers: List[nn.Module] = []
        prev_size = self.input_size

        for h_size in hidden_sizes:
            layers.append(nn.Linear(prev_size, h_size))
            if use_bn:
                layers.append(nn.BatchNorm1d(h_size))
            layers.append(activation_cls())
            if dropout > 0.0:
                layers.append(nn.Dropout(dropout))
            prev_size = h_size

        # Output head
        layers.append(nn.Linear(prev_size, self.output_size))

        self.network = nn.Sequential(*layers)

        # Weight initialization
        self._init_weights()

    def _init_weights(self) -> None:
        for m in self.modules():
            if isinstance(m, nn.Linear):
                nn.init.kaiming_normal_(m.weight, nonlinearity="relu")
                if m.bias is not None:
                    nn.init.zeros_(m.bias)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        """Forward pass.

        Args:
            x: (batch, features)

        Returns:
            (batch, output_size)  -- raw logits for classification,
                                     linear output for regression.
        """
        return self.network(x)
