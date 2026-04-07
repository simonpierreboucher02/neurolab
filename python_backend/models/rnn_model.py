"""
NeuroLab - Basic (Elman) RNN model.

Configurable layers, hidden size, dropout. Suitable for simple sequence tasks.
"""

from typing import Any, Dict

import torch
from torch import nn


class RNNModel(nn.Module):
    """Configurable vanilla RNN.

    Config keys:
        input_size (int):    Features per time step.
        output_size (int):   Final output dimension.
        hidden_size (int):   RNN hidden dimension.  Default 128.
        num_layers (int):    Number of stacked RNN layers.  Default 2.
        dropout (float):     Dropout between RNN layers (ignored when
                             num_layers == 1).  Default 0.0.
        nonlinearity (str):  'tanh' | 'relu'.  Default 'tanh'.
        task (str):          'regression' | 'classification'.
    """

    def __init__(self, config: Dict[str, Any]) -> None:
        super().__init__()

        self.input_size: int = config["input_size"]
        self.output_size: int = config["output_size"]
        self.hidden_size: int = int(config.get("hidden_size", 128))
        self.num_layers: int = int(config.get("num_layers", 2))
        self.task: str = config.get("task", "regression").lower()

        dropout: float = float(config.get("dropout", 0.0))
        nonlinearity: str = config.get("nonlinearity", "tanh").lower()

        self.rnn = nn.RNN(
            input_size=self.input_size,
            hidden_size=self.hidden_size,
            num_layers=self.num_layers,
            batch_first=True,
            dropout=dropout if self.num_layers > 1 else 0.0,
            nonlinearity=nonlinearity,
        )

        self.layer_norm = nn.LayerNorm(self.hidden_size)
        self.dropout = nn.Dropout(dropout)
        self.fc = nn.Linear(self.hidden_size, self.output_size)

        self._init_weights()

    def _init_weights(self) -> None:
        for name, param in self.rnn.named_parameters():
            if "weight_ih" in name:
                nn.init.xavier_uniform_(param)
            elif "weight_hh" in name:
                nn.init.orthogonal_(param)
            elif "bias" in name:
                nn.init.zeros_(param)
        nn.init.xavier_uniform_(self.fc.weight)
        nn.init.zeros_(self.fc.bias)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        """Forward pass.

        Args:
            x: (batch, seq_len, features)

        Returns:
            (batch, output_size)
        """
        rnn_out, _ = self.rnn(x)  # (batch, seq_len, hidden_size)
        last = rnn_out[:, -1, :]  # (batch, hidden_size)
        last = self.layer_norm(last)
        last = self.dropout(last)
        out = self.fc(last)  # (batch, output_size)
        return out
