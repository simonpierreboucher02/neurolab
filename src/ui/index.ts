// ─────────────────────────────────────────────────────────────────────────────
// NeuroLab — UI Module Public API
// ─────────────────────────────────────────────────────────────────────────────

// Theme & constants
export {
  Colors,
  Tokens,
  BoxChars,
  BoxStyle,
  BannerBoxStyle,
  TableChars,
  MinimalTableChars,
  ProgressChars,
  Layout,
} from './theme';
export type { ColorName } from './theme';

// ESM dynamic loader
export {
  getChalk,
  getOra,
  getBoxen,
  getFigures,
  getStripAnsi,
  preloadAll,
} from './esm-loader';

// Banner / header
export {
  renderBanner,
  renderCommandHeader,
  renderFooter,
} from './banner';

// Tables
export {
  renderTable,
  renderMetricsTable,
  renderColumnsTable,
  renderComparisonTable,
} from './table';
export type {
  TableOptions,
  MetricEntry,
  ColumnInfo,
  RunSummary,
} from './table';

// Progress / spinners
export {
  createSpinner,
  withSpinner,
  renderProgressBar,
  renderEpochProgress,
  renderTrainingHeader,
  renderTrainingSummary,
} from './progress';
export type {
  TrainingConfig,
  EpochMetrics,
  TrainingSummary,
} from './progress';

// Charts
export {
  renderLossChart,
  renderMetricChart,
  renderComparisonChart,
} from './charts';
export type {
  LossHistory,
  ChartSeries,
} from './charts';

// Formatting utilities
export {
  formatDuration,
  formatNumber,
  formatPercent,
  formatBytes,
  formatMetricValue,
  sectionHeader,
  successMessage,
  errorMessage,
  warningMessage,
  infoMessage,
  suggestedCommands,
  keyValue,
  dim,
  bold,
  renderModelSummary,
} from './format';
export type {
  ModelLayerInfo,
  ModelInfo,
} from './format';
