// ─────────────────────────────────────────────────────────────────────────────
// NeuroLab — Banner / Header
// Premium ASCII art banner with boxen framing
// ─────────────────────────────────────────────────────────────────────────────

import { Colors, BannerBoxStyle } from './theme';
import { getChalk, getBoxen } from './esm-loader';

// Compact, elegant ASCII logotype — evokes neural-network nodes/paths.
const LOGO_LINES = [
  '  _   _                      _          _     ',
  ' | \\ | | ___ _   _ _ __ ___| |    __ _| |__  ',
  ' |  \\| |/ _ \\ | | | \'__/ _ \\ |   / _` | \'_ \\ ',
  ' | |\\  |  __/ |_| | | | (_) | |__| (_| | |_) |',
  ' |_| \\_|\\___|\\__,_|_|  \\___/|_____\\__,_|_.__/ ',
];

/**
 * Render the main NeuroLab banner.
 *
 * @param version  Semantic version string (e.g. "0.1.0")
 * @returns        Fully styled, boxen-framed banner string ready for console.log
 */
export async function renderBanner(version?: string): Promise<string> {
  const chalk = await getChalk();
  const boxen = await getBoxen();

  const ver = version ?? '0.1.0';

  // Colorise the logo with a gradient from brand to primary
  const gradientColors = [
    Colors.brand,
    Colors.brand,
    Colors.primaryLight,
    Colors.primary,
    Colors.primaryDim,
  ];

  const coloredLogo = LOGO_LINES.map((line, i) => {
    const color = gradientColors[i % gradientColors.length]!;
    return chalk.hex(color)(line);
  }).join('\n');

  // Subtitle + version line
  const subtitle = chalk.hex(Colors.muted)('  Research-Grade Neural Network Laboratory');
  const versionLine = chalk.hex(Colors.muted)('  v') + chalk.hex(Colors.brand).bold(ver)
    + chalk.hex(Colors.muted)('  \u2502  ')
    + chalk.hex(Colors.muted).italic('Build. Train. Visualize.');

  const inner = [
    '',
    coloredLogo,
    '',
    subtitle,
    versionLine,
    '',
  ].join('\n');

  return boxen(inner, {
    ...BannerBoxStyle,
    borderColor: Colors.brand,
    title: chalk.hex(Colors.brand).bold(' \u25C6 NeuroLab '),
    titleAlignment: 'center',
  });
}

/**
 * Render a compact one-line header for sub-commands.
 *
 * @param commandName  e.g. "train", "inspect", "predict"
 */
export async function renderCommandHeader(commandName: string): Promise<string> {
  const chalk = await getChalk();

  const brand = chalk.hex(Colors.brand).bold('NeuroLab');
  const sep = chalk.hex(Colors.muted)(' \u25B8 ');
  const cmd = chalk.hex(Colors.primary).bold(commandName);

  return `\n${brand}${sep}${cmd}\n`;
}

/**
 * Render a minimal "powered by" footer.
 */
export async function renderFooter(): Promise<string> {
  const chalk = await getChalk();

  const line = chalk.hex(Colors.muted)(
    '\u2500'.repeat(50),
  );
  const footer = chalk.hex(Colors.muted).italic(
    '  Powered by NeuroLab \u2022 https://github.com/neurolab',
  );

  return `${line}\n${footer}\n`;
}
