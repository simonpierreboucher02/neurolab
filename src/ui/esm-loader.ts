// ─────────────────────────────────────────────────────────────────────────────
// NeuroLab — ESM Dynamic Loader
// Lazy-loads ESM-only packages (chalk v5, ora v8, boxen v8, figures v6)
// into a CommonJS runtime. Each module is cached after first import.
// ─────────────────────────────────────────────────────────────────────────────

// ---------------------------------------------------------------------------
// chalk
// ---------------------------------------------------------------------------
type ChalkModule = typeof import('chalk');
type ChalkInstance = ChalkModule['default'];

let _chalk: ChalkInstance | null = null;

export async function getChalk(): Promise<ChalkInstance> {
  if (!_chalk) {
    const mod: ChalkModule = await import('chalk');
    _chalk = mod.default;
  }
  return _chalk;
}

// ---------------------------------------------------------------------------
// ora
// ---------------------------------------------------------------------------
type OraModule = typeof import('ora');
type OraFunction = OraModule['default'];

let _ora: OraFunction | null = null;

export async function getOra(): Promise<OraFunction> {
  if (!_ora) {
    const mod: OraModule = await import('ora');
    _ora = mod.default;
  }
  return _ora;
}

// ---------------------------------------------------------------------------
// boxen
// ---------------------------------------------------------------------------
type BoxenModule = typeof import('boxen');
type BoxenFunction = BoxenModule['default'];

let _boxen: BoxenFunction | null = null;

export async function getBoxen(): Promise<BoxenFunction> {
  if (!_boxen) {
    const mod: BoxenModule = await import('boxen');
    _boxen = mod.default;
  }
  return _boxen;
}

// ---------------------------------------------------------------------------
// figures
// ---------------------------------------------------------------------------
type FiguresModule = typeof import('figures');
type FiguresExport = FiguresModule['default'];

let _figures: FiguresExport | null = null;

export async function getFigures(): Promise<FiguresExport> {
  if (!_figures) {
    const mod: FiguresModule = await import('figures');
    _figures = mod.default;
  }
  return _figures;
}

// ---------------------------------------------------------------------------
// strip-ansi
// ---------------------------------------------------------------------------
type StripAnsiModule = typeof import('strip-ansi');
type StripAnsiFunction = StripAnsiModule['default'];

let _stripAnsi: StripAnsiFunction | null = null;

export async function getStripAnsi(): Promise<StripAnsiFunction> {
  if (!_stripAnsi) {
    const mod: StripAnsiModule = await import('strip-ansi');
    _stripAnsi = mod.default;
  }
  return _stripAnsi;
}

// ---------------------------------------------------------------------------
// Preload all — call once at CLI startup to front-load the dynamic imports.
// ---------------------------------------------------------------------------
export async function preloadAll(): Promise<void> {
  await Promise.all([
    getChalk(),
    getOra(),
    getBoxen(),
    getFigures(),
    getStripAnsi(),
  ]);
}
