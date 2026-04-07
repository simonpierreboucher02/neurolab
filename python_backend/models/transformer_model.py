"""
NeuroLab - Transformer model for sequence / timeseries data.

Includes sinusoidal positional encoding, configurable encoder layers,
multi-head attention, and feedforward dimensions.
"""

import math
from typing import Any, Dict

import torch
from torch import nn


class PositionalEncoding(nn.Module):
    """Sinusoidal positional encoding (Vaswani et al., 2017)."""

    def __init__(self, d_model: int, max_len: int = 5000, dropout: float = 0.1) -> None:
        super().__init__()
        self.dropout = nn.Dropout(dropout)

        pe = torch.zeros(max_len, d_model)  # (max_len, d_model)
        position = torch.arange(0, max_len, dtype=torch.float32).unsqueeze(1)
        div_term = torch.exp(
            torch.arange(0, d_model, 2, dtype=torch.float32) * (-math.log(10000.0) / d_model)
        )
        pe[:, 0::2] = torch.sin(position * div_term)
        # For odd d_model the cosine slice is one element shorter than div_term
        pe[:, 1::2] = torch.cos(position * div_term[: pe[:, 1::2].shape[1]])
        pe = pe.unsqueeze(0)  # (1, max_len, d_model)
        self.register_buffer("pe", pe)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        """Add positional encoding to input embeddings.

        Args:
            x: (batch, seq_len, d_model)
        """
        x = x + self.pe[:, : x.size(1), :]
        return self.dropout(x)


class TransformerModel(nn.Module):
    """Encoder-only Transformer for sequence regression / classification / forecasting.

    Config keys:
        input_size (int):   Features per time step.
        output_size (int):  Final output dimension.
        d_model (int):      Internal embedding dimension.  Default 128.
        num_heads (int):    Number of attention heads.  Default 4.
        num_layers (int):   Number of Transformer encoder layers.  Default 2.
        d_ff (int):         Feedforward hidden dimension.  Default 256.
        dropout (float):    Dropout rate.  Default 0.1.
        max_len (int):      Maximum sequence length for positional encoding.
                            Default 5000.
        task (str):         'regression' | 'classification' | 'timeseries'.
        pooling (str):      'last' | 'mean' | 'cls'.  Default 'mean'.
    """

    def __init__(self, config: Dict[str, Any]) -> None:
        super().__init__()

        self.input_size: int = config["input_size"]
        self.output_size: int = config["output_size"]
        self.d_model: int = int(config.get("d_model", 128))
        self.num_heads: int = int(config.get("num_heads", 4))
        self.num_layers: int = int(config.get("num_layers", 2))
        d_ff: int = int(config.get("d_ff", 256))
        dropout: float = float(config.get("dropout", 0.1))
        max_len: int = int(config.get("max_len", 5000))
        self.task: str = config.get("task", "regression").lower()
        self.pooling: str = config.get("pooling", "mean").lower()

        # Project input features to d_model
        self.input_proj = nn.Linear(self.input_size, self.d_model)

        # Positional encoding
        self.pos_encoder = PositionalEncoding(self.d_model, max_len=max_len, dropout=dropout)

        # Transformer encoder
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=self.d_model,
            nhead=self.num_heads,
            dim_feedforward=d_ff,
            dropout=dropout,
            activation="gelu",
            batch_first=True,
            norm_first=True,
        )
        self.encoder = nn.TransformerEncoder(
            encoder_layer,
            num_layers=self.num_layers,
            norm=nn.LayerNorm(self.d_model),
        )

        # Output head
        self.output_norm = nn.LayerNorm(self.d_model)
        self.output_dropout = nn.Dropout(dropout)
        self.fc_out = nn.Linear(self.d_model, self.output_size)

        self._init_weights()

    def _init_weights(self) -> None:
        for p in self.parameters():
            if p.dim() > 1:
                nn.init.xavier_uniform_(p)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        """Forward pass.

        Args:
            x: (batch, seq_len, features)

        Returns:
            (batch, output_size)
        """
        # Project to d_model
        x = self.input_proj(x)  # (batch, seq_len, d_model)
        x = self.pos_encoder(x)

        # Encode
        x = self.encoder(x)  # (batch, seq_len, d_model)

        # Pool across the sequence dimension
        if self.pooling == "last":
            pooled = x[:, -1, :]
        elif self.pooling == "mean":
            pooled = x.mean(dim=1)
        elif self.pooling == "cls":
            # Use first token (caller should prepend a CLS token if desired)
            pooled = x[:, 0, :]
        else:
            pooled = x.mean(dim=1)

        pooled = self.output_norm(pooled)
        pooled = self.output_dropout(pooled)
        out = self.fc_out(pooled)  # (batch, output_size)
        return out
