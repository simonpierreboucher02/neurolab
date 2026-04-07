"""
NeuroLab - 1D Convolutional Neural Network for tabular / sequence data.

Configurable channel sizes, kernel sizes, dropout, and pooling strategy.
Accepts (batch, seq_len, features) input and returns (batch, output_size).
"""

from typing import Any, Dict, List, Optional

import torch
from torch import nn


class CNN1DModel(nn.Module):
    """Configurable 1-D CNN.

    The network treats the *features* dimension as channels and convolves
    over the *sequence* (time) dimension.

    Input is expected as ``(batch, seq_len, features)`` and is internally
    transposed to ``(batch, features, seq_len)`` to match PyTorch Conv1d
    conventions.

    Config keys:
        input_size (int):            Number of input features (channels in).
        output_size (int):           Final output dimension.
        channels (list[int]):        Output channels for each conv block.
                                     Default [64, 128, 256].
        kernel_sizes (list[int]):    Kernel size per conv block (same length as
                                     *channels*).  Default [3, 3, 3].
        dropout (float):             Dropout rate after each conv block.
                                     Default 0.0.
        pool_type (str):             'adaptive_avg' | 'adaptive_max' | 'global_avg'.
                                     Default 'adaptive_avg'.
        task (str):                  'regression' | 'classification' | 'timeseries'.
        batch_norm (bool):           Apply batch normalization.  Default True.
    """

    def __init__(self, config: Dict[str, Any]) -> None:
        super().__init__()

        self.input_size: int = config["input_size"]
        self.output_size: int = config["output_size"]
        self.task: str = config.get("task", "regression").lower()

        channels: List[int] = config.get("channels", [64, 128, 256])
        kernel_sizes: List[int] = config.get("kernel_sizes", [3, 3, 3])
        dropout: float = float(config.get("dropout", 0.0))
        pool_type: str = config.get("pool_type", "adaptive_avg").lower()
        use_bn: bool = config.get("batch_norm", True)

        if len(kernel_sizes) != len(channels):
            raise ValueError(
                f"channels ({len(channels)}) and kernel_sizes ({len(kernel_sizes)}) "
                "must have the same length."
            )

        # Build conv blocks
        blocks: List[nn.Module] = []
        in_ch = self.input_size
        for out_ch, ks in zip(channels, kernel_sizes):
            padding = ks // 2  # same padding
            blocks.append(nn.Conv1d(in_ch, out_ch, kernel_size=ks, padding=padding))
            if use_bn:
                blocks.append(nn.BatchNorm1d(out_ch))
            blocks.append(nn.GELU())
            if dropout > 0.0:
                blocks.append(nn.Dropout(dropout))
            in_ch = out_ch

        self.conv_layers = nn.Sequential(*blocks)

        # Global pooling
        if pool_type == "adaptive_avg":
            self.pool = nn.AdaptiveAvgPool1d(1)
        elif pool_type == "adaptive_max":
            self.pool = nn.AdaptiveMaxPool1d(1)
        elif pool_type == "global_avg":
            self.pool = nn.AdaptiveAvgPool1d(1)
        else:
            raise ValueError(
                f"Unknown pool_type '{pool_type}'. "
                "Supported: adaptive_avg, adaptive_max, global_avg."
            )

        # Classifier / regressor head
        self.fc = nn.Sequential(
            nn.Linear(channels[-1], channels[-1] // 2),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(channels[-1] // 2, self.output_size),
        )

        self._init_weights()

    def _init_weights(self) -> None:
        for m in self.modules():
            if isinstance(m, nn.Conv1d):
                nn.init.kaiming_normal_(m.weight, nonlinearity="linear")
                if m.bias is not None:
                    nn.init.zeros_(m.bias)
            elif isinstance(m, nn.Linear):
                nn.init.kaiming_normal_(m.weight, nonlinearity="linear")
                if m.bias is not None:
                    nn.init.zeros_(m.bias)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        """Forward pass.

        Args:
            x: (batch, seq_len, features)  -- features treated as channels.

        Returns:
            (batch, output_size)
        """
        # Conv1d expects (batch, channels, length)
        x = x.transpose(1, 2)  # (batch, features, seq_len)
        x = self.conv_layers(x)  # (batch, channels[-1], seq_len')
        x = self.pool(x).squeeze(-1)  # (batch, channels[-1])
        out = self.fc(x)  # (batch, output_size)
        return out
