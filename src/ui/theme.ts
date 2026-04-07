// ─────────────────────────────────────────────────────────────────────────────
// NeuroLab — Theme & Color Palette
// Research-grade visual identity for terminal rendering
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Core color palette – hex values consumed by chalk.hex().
 * Every shade is chosen for readability on both dark and light terminals,
 * with slight bias toward dark backgrounds (the research-tool norm).
 */
export const Colors = {
  /** Primary accent — a bright, authoritative cyan-blue */
  primary: '#5EAFF5',

  /** Lighter primary variant for highlights */
  primaryLight: '#8AC7FF',

  /** Darker primary for subtle accents */
  primaryDim: '#3A7BBF',

  /** Success signals — confident green */
  success: '#4ADE80',

  /** Warning signals — warm amber */
  warning: '#FBBF24',

  /** Error signals — clear but not alarming red */
  error: '#F87171',

  /** Muted / dim text — readable gray */
  muted: '#6B7280',

  /** Accent for secondary highlights — soft violet */
  accent: '#A78BFA',

  /** Brand color — distinctive teal for NeuroLab identity */
  brand: '#06B6D4',

  /** Brand secondary — deeper teal */
  brandDark: '#0891B2',

  /** Metric / value display — warm orange for numeric emphasis */
  metric: '#FB923C',

  /** Info — calm blue */
  info: '#60A5FA',

  /** White-ish for high-contrast text */
  text: '#E5E7EB',

  /** Subtle border / separator color */
  border: '#374151',

  /** Background hint (for mental model, not rendered) */
  surface: '#1F2937',
} as const;

export type ColorName = keyof typeof Colors;

/**
 * Semantic token mapping — maps purpose to color.
 */
export const Tokens = {
  heading: Colors.primary,
  subheading: Colors.primaryLight,
  label: Colors.muted,
  value: Colors.text,
  positive: Colors.success,
  negative: Colors.error,
  neutral: Colors.warning,
  dimmed: Colors.muted,
  highlight: Colors.accent,
  brandMark: Colors.brand,
} as const;

/**
 * Unicode box-drawing characters for consistent borders.
 */
export const BoxChars = {
  topLeft: '\u250C',
  topRight: '\u2510',
  bottomLeft: '\u2514',
  bottomRight: '\u2518',
  horizontal: '\u2500',
  vertical: '\u2502',
  teeRight: '\u251C',
  teeLeft: '\u2524',
  teeDown: '\u252C',
  teeUp: '\u2534',
  cross: '\u253C',
  heavyHorizontal: '\u2501',
  heavyVertical: '\u2503',
  dot: '\u00B7',
  bullet: '\u2022',
  arrow: '\u25B6',
  arrowRight: '\u2192',
  checkMark: '\u2713',
  crossMark: '\u2717',
  diamond: '\u25C6',
  circle: '\u25CB',
  filledCircle: '\u25CF',
  triangleRight: '\u25B8',
  ellipsis: '\u2026',
} as const;

/**
 * Boxen style configuration for framed panels.
 */
export const BoxStyle = {
  padding: { top: 0, bottom: 0, left: 1, right: 1 },
  margin: { top: 0, bottom: 0, left: 0, right: 0 },
  borderStyle: 'round' as const,
  dimBorder: false,
} as const;

/**
 * Boxen style for the main banner.
 */
export const BannerBoxStyle = {
  padding: { top: 0, bottom: 0, left: 2, right: 2 },
  margin: { top: 1, bottom: 1, left: 0, right: 0 },
  borderStyle: 'double' as const,
  dimBorder: false,
} as const;

/**
 * cli-table3 character set for clean, modern table borders.
 */
export const TableChars = {
  'top': '\u2500',
  'top-mid': '\u252C',
  'top-left': '\u250C',
  'top-right': '\u2510',
  'bottom': '\u2500',
  'bottom-mid': '\u2534',
  'bottom-left': '\u2514',
  'bottom-right': '\u2518',
  'left': '\u2502',
  'left-mid': '\u251C',
  'mid': '\u2500',
  'mid-mid': '\u253C',
  'right': '\u2502',
  'right-mid': '\u2524',
  'middle': '\u2502',
} as const;

/**
 * Minimal table chars — no heavy borders, just vertical separators.
 */
export const MinimalTableChars = {
  'top': '',
  'top-mid': '',
  'top-left': '',
  'top-right': '',
  'bottom': '',
  'bottom-mid': '',
  'bottom-left': '',
  'bottom-right': '',
  'left': '',
  'left-mid': '',
  'mid': '\u2500',
  'mid-mid': '\u2500',
  'right': '',
  'right-mid': '',
  'middle': ' ',
} as const;

/**
 * Progress bar characters.
 */
export const ProgressChars = {
  filled: '\u2588',
  partials: [' ', '\u258F', '\u258E', '\u258D', '\u258C', '\u258B', '\u258A', '\u2589', '\u2588'] as const,
  empty: '\u2591',
  leftCap: '',
  rightCap: '',
} as const;

/**
 * Consistent spacing / widths.
 */
export const Layout = {
  maxWidth: 100,
  labelWidth: 20,
  sectionDividerWidth: 60,
  chartDefaultWidth: 70,
  chartDefaultHeight: 12,
  progressBarWidth: 30,
  indent: '  ',
} as const;
