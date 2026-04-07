"""
NeuroLab - GRU model.

Configurable layers, hidden size, dropout. A lighter alternative to LSTM
with comparable performance on many sequence tasks.
"""

from typing import Any, Dict

import torch
from torch import nn


class GRUModel(nn.Module):
    """Configurable GRU network.

    Config keys:
        input_size (int):       Features per time step.
        output_size (int):      Final output dimension.
        hidden_size (int):      GRU hidden dimension.  Default 128.
        num_layers (int):       Number of stacked GRU layers.  Default 2.
        dropout (float):        Dropout between GRU layers (ignored when
                                num_layers == 1).  Default 0.0.
        bidirectional (bool):   Use bidirectional GRU.  Default False.
        task (str):             'regression' | 'classification' | 'timeseries'.
    """

    def __init__(self, config: Dict[str, Any]) -> None:
        super().__init__()

        self.input_size: int = config["input_size"]
        self.output_size: int = config["output_size"]
        self.hidden_size: int = int(config.get("hidden_size", 128))
        self.num_layers: int = int(config.get("num_layers", 2))
        self.bidirectional: bool = bool(config.get("bidirectional", False))
        self.task: str = config.get("task", "regression").lower()

        dropout: float = float(config.get("dropout", 0.0))

        self.gru = nn.GRU(
            input_size=self.input_size,
            hidden_size=self.hidden_size,
            num_layers=self.num_layers,
            batch_first=True,
            dropout=dropout if self.num_layers > 1 else 0.0,
            bidirectional=self.bidirectional,
        )

        gru_out_size = self.hidden_size * (2 if self.bidirectional else 1)

        self.layer_norm = nn.LayerNorm(gru_out_size)
        self.dropout = nn.Dropout(dropout)
        self.fc = nn.Linear(gru_out_size, self.output_size)

        self._init_weights()

    def _init_weights(self) -> None:
        for name, param in self.gru.named_parameters():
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
        gru_out, _ = self.gru(x)  # (batch, seq_len, hidden*dirs)
        last = gru_out[:, -1, :]  # (batch, hidden*dirs)
        last = self.layer_norm(last)
        last = self.dropout(last)
        out = self.fc(last)  # (batch, output_size)
        return out
