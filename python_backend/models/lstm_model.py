"""
NeuroLab - LSTM model.

Supports configurable layers, hidden size, dropout, bidirectionality, and
task modes for regression, classification, and timeseries forecasting.
"""

from typing import Any, Dict

import torch
from torch import nn


class LSTMModel(nn.Module):
    """Configurable LSTM network.

    Config keys:
        input_size (int):       Number of input features per time step.
        output_size (int):      Number of output units.
        hidden_size (int):      LSTM hidden dimension.  Default 128.
        num_layers (int):       Number of stacked LSTM layers.  Default 2.
        dropout (float):        Dropout between LSTM layers (ignored when
                                num_layers == 1).  Default 0.0.
        bidirectional (bool):   Use bidirectional LSTM.  Default False.
        task (str):             'regression' | 'classification' | 'timeseries'.
        use_attention (bool):   Apply a simple attention pooling over the
                                sequence output instead of taking the last
                                hidden state.  Default False.
    """

    def __init__(self, config: Dict[str, Any]) -> None:
        super().__init__()

        self.input_size: int = config["input_size"]
        self.output_size: int = config["output_size"]
        self.hidden_size: int = int(config.get("hidden_size", 128))
        self.num_layers: int = int(config.get("num_layers", 2))
        self.bidirectional: bool = bool(config.get("bidirectional", False))
        self.task: str = config.get("task", "regression").lower()
        self.use_attention: bool = bool(config.get("use_attention", False))

        dropout: float = float(config.get("dropout", 0.0))

        self.lstm = nn.LSTM(
            input_size=self.input_size,
            hidden_size=self.hidden_size,
            num_layers=self.num_layers,
            batch_first=True,
            dropout=dropout if self.num_layers > 1 else 0.0,
            bidirectional=self.bidirectional,
        )

        lstm_out_size = self.hidden_size * (2 if self.bidirectional else 1)

        if self.use_attention:
            self.attn_weight = nn.Linear(lstm_out_size, 1, bias=False)

        self.layer_norm = nn.LayerNorm(lstm_out_size)
        self.dropout = nn.Dropout(dropout)
        self.fc = nn.Linear(lstm_out_size, self.output_size)

        self._init_weights()

    def _init_weights(self) -> None:
        for name, param in self.lstm.named_parameters():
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
        lstm_out, _ = self.lstm(x)  # (batch, seq_len, hidden*dirs)

        if self.use_attention:
            # Simple additive attention
            scores = self.attn_weight(lstm_out).squeeze(-1)  # (batch, seq_len)
            weights = torch.softmax(scores, dim=-1).unsqueeze(-1)  # (batch, seq_len, 1)
            context = (lstm_out * weights).sum(dim=1)  # (batch, hidden*dirs)
        else:
            # Use the last time-step output
            context = lstm_out[:, -1, :]  # (batch, hidden*dirs)

        context = self.layer_norm(context)
        context = self.dropout(context)
        out = self.fc(context)  # (batch, output_size)
        return out
