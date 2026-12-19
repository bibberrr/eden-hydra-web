/**
 * NativeCodeLab — pure live-code runtime for the native EDEN // HYDRA v8 Live Studio.
 * No DOM, no Three.js, no imports, no eval/new Function, no network: it parses, validates and
 * dispatches to the app-supplied `NativeCodeHost`, which forwards normalised values to the
 * existing native v8 objects (VisualLab, NativeVJ, SynthEngine, exosuit tools, quality, travel).
 *
 * DSL — one statement per line: `command.name(arg, ...)`. `#` and `//` start a comment outside
 * quoted strings. Arguments are literals only: numbers (0.5, -2, 1e2), single/double-quoted
 * strings (\n \t \r \\ \" \' escapes) and booleans. No variables, expressions or nesting.
 *     # native TSL presets & decks
 *     eden.visual.preset(2)        // Neon Tunnel (0 Aurora Drift, 1 Ion Storm, …)
 *     vj.rig.on()                  // enter the dual-deck NativeVJ rig
 *     vj.rig.deck("A", 4)          // Starfield on deck A (0..7, wraps)
 *     vj.rig.crossfade(0.5)        // A/B mix, clamped 0..1
 *     vj.rig.fx(1)                 // Glitch FX pulse
 *     synth.bpm(110)               // Planet Synth tempo, 40..140
 *     print("live")                // info-only line in the run log
 * getReference() lists all 23 canonical commands, each with a runnable signature sample and its
 * aliases in the description; getExamples() holds 8 ready-to-run programs.
 *
 * TRANSACTIONAL RUN — run(source) parses and validates EVERY line and builds the call list
 * without touching the host. Any parse/validation error returns {ok:false, commands:0,
 * messages:[all errors]} and applies nothing. Only a fully valid program is dispatched, in line
 * order: one ok message per statement (print yields info). If a host callback throws, dispatch
 * stops with ok:false and commands = callbacks that completed; a pure layer cannot roll back.
 *
 * NORMALISATION — host callbacks only see safe values: selectors wrap as integers (preset % 6,
 * deck % 8, tool % 8, portal mode % 6, synth patch % 3); hue wraps into [0,360); vj.fx must be
 * an integer 0..7 (error otherwise, no wrap); crossfade, visual speed and synth volume clamp to
 * [0,1]; vj speed clamps to [0,4]; synth bpm rounds then clamps to [40,140]; toast trims,
 * requires non-empty text and cuts at 180 chars; print cuts at 400 chars. Notes ("wrapped from …",
 * "clamped from …") are appended to the ok message.
 *
 * HOST — all 20 methods are required. Each receives a normalised value and forwards it to the
 * existing native control: setVisualPreset → selectVisualPreset(i, true); setVisualHue →
 * visual.setHue(deg); setVisualSpeed → visual.setSpeed(v01); setVjActive → setVjActive(on);
 * setVjDeck → vj.setDeckPreset(deck, i) + refreshVjUi(); setVjCrossfade → vj.setCrossfade(v);
 * setVjHue → vj.setHue(deg); setVjSpeed → vj.setSpeed(v); pulseVjFx → pulseVjFx(i);
 * selectTool → selectNativeTool(i); setVisor / setPortalGunMode → set the field and call
 * refreshNativeToolUi(); setQuality → pick QUALITIES by id, applyQuality() + labels;
 * setSynthBpm/Volume/Patch/Mode → synth.setBpm / setVolume / setPatch / setMode; nextWorld →
 * openGateTravel() (random OTHER world, in place); travelWorld → worldById.get(id), then
 * void travelToWorld(world); toast → showToast(message). The real adapter lives inside main.ts
 * (EdenApp members are private); this file never imports it.
 *
 * BUFFER, SLOTS, PERSISTENCE — run() keeps its input as the current source buffer even when
 * invalid (drafts survive). There are 8 zero-based slots: saveSlot(n, source = buffer) writes
 * a slot; loadSlot(n) copies a slot into the buffer and returns it but does NOT run it — call
 * run(loadSlot(n)). Invalid slot numbers throw RangeError. serialize() → JSON
 * {format:'eden.native-code-lab', version:1, source, slots}. restore(json) validates everything
 * first and returns false, leaving state untouched, on bad input.
 */

export type NativeDeck = 'A' | 'B';
export type NativeQuality = 'balanced' | 'ultra' | 'performance';
export type NativeSynthMode = 'dorian' | 'phrygian' | 'lydian' | 'hirajoshi';

export interface CodeMessage { line: number; level: 'ok' | 'error' | 'info'; text: string; }
export interface CodeRunResult { ok: boolean; messages: CodeMessage[]; commands: number; }
export interface CodeExample { name: string; source: string; }
export interface CodeReferenceItem { name: string; signature: string; description: string; }

/** Callbacks into the native v8 app. Every argument is already validated and normalised. */
export interface NativeCodeHost {
  setVisualPreset(index: number): void;             // 0..5, VisualLab preset
  setVisualHue(deg: number): void;                  // 0..360, VisualLab.setHue
  setVisualSpeed(v01: number): void;                // 0..1 normalised, VisualLab.setSpeed
  setVjActive(active: boolean): void;               // Visual Lab ↔ VJ rig
  setVjDeck(deck: NativeDeck, index: number): void; // 0..7, NativeVJ.setDeckPreset
  setVjCrossfade(v01: number): void;                // 0..1
  setVjHue(deg: number): void;                      // 0..360, NativeVJ.setHue
  setVjSpeed(v: number): void;                      // 0..4, NativeVJ.setSpeed
  pulseVjFx(index: number): void;                   // 0..7, NativeVJ.pulseFx
  selectTool(index: number): void;                  // 0..7, NATIVE_TOOLS
  setVisor(on: boolean): void;
  setPortalGunMode(index: number): void;            // 0..5, PORTAL_GUN_MODES
  setQuality(id: NativeQuality): void;              // QUALITIES id
  setSynthBpm(bpm: number): void;                   // 40..140, SynthEngine.setBpm
  setSynthVolume(v01: number): void;                // 0..1, SynthEngine.setVolume
  setSynthPatch(index: number): void;               // 0..2, SynthEngine.setPatch
  setSynthMode(mode: NativeSynthMode): void;        // SynthEngine.setMode
  nextWorld(): void;                                // random OTHER world, in place
  travelWorld(worldId: string): void;               // atlas world id (own lookup/toast in host)
  toast(message: string): void;
}

/** Number of zero-based code slots kept by NativeCodeLab. */
export const NATIVE_CODE_SLOTS = 8;
const LAB_FORMAT = 'eden.native-code-lab';
const LAB_VERSION = 1;
const TOAST_MAX = 180;
const PRINT_MAX = 400;

// Mirrors the native v8 tables: VisualLab.VISUAL_PRESETS, NativeVJ.VJ_PRESETS/VJ_FX,
// EdenApp NATIVE_TOOLS / PORTAL_GUN_MODES / QUALITIES, SynthEngine.SYNTH_PATCHES/SYNTH_MODES.
const VISUAL_NAMES = ['Aurora Drift', 'Ion Storm', 'Neon Tunnel', 'Liquid Mirror', 'Event Horizon', 'Kaleido Bloom'] as const;
const DECK_NAMES = ['Plasma', 'Tunnel', 'Kaleido', 'Liquid', 'Starfield', 'Grid', 'Vortex', 'Ripple'] as const;
const FX_NAMES = ['Strobe', 'Glitch', 'Chroma', 'Freeze', 'Kaleido', 'Zoom', 'Invert', 'Flare'] as const;
const TOOL_NAMES = ['Hands', 'Energy Orb', 'Wrist Grapple', 'Holo-Scanner', 'Crystal Builder', 'Visor', 'Portal Gun', 'Voxel Multi-Tool'] as const;
const PORTAL_NAMES = ['DIMENSION HOP', 'PLANET CLASH', 'PORTAL × PORTAL', 'TWIN A↔B', 'REALITY ANOMALY', 'CITADEL CLUSTER'] as const;
const PATCH_NAMES = ['Deep Eden', 'Glass Canopy', 'Iron Pulse'] as const;
const SYNTH_MODE_IDS = ['dorian', 'phrygian', 'lydian', 'hirajoshi'] as const;
const QUALITY_IDS = ['balanced', 'ultra', 'performance'] as const;
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/;
const NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const WORLD_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/;
const ESCAPES = new Map<string, string>([['n', '\n'], ['t', '\t'], ['r', '\r'], ['\\', '\\'], ['"', '"'], ["'", "'"]]);

type CommandId =
  | 'visual.preset' | 'visual.hue' | 'visual.speed'
  | 'vj.mode' | 'vj.rig.on' | 'vj.rig.off' | 'vj.deck' | 'vj.crossfade' | 'vj.fx' | 'vj.hue' | 'vj.speed'
  | 'explorer.tool' | 'explorer.visor' | 'explorer.portals' | 'quality'
  | 'world.next' | 'world.travel' | 'toast' | 'print'
  | 'synth.bpm' | 'synth.volume' | 'synth.patch' | 'synth.mode';

type Literal = string | number | boolean;
interface Statement { line: number; command: CommandId; args: Literal[]; }
interface NativeOp { line: number; summary: string; info?: string; run: (host: NativeCodeHost) => void; }
class DslError extends Error {}

const ALIASES = new Map<string, CommandId>();
function alias(id: CommandId, names: string): void {
  for (const name of [id, ...names.split(' ')]) ALIASES.set(name, id);
}
alias('visual.preset', 'preset eden.visual.preset'); alias('visual.hue', 'eden.visual.hue'); alias('visual.speed', 'eden.visual.speed');
alias('vj.mode', 'vj.rig.mode vj.active'); alias('vj.rig.on', 'vj.on'); alias('vj.rig.off', 'vj.off'); alias('vj.deck', 'vj.rig.deck');
alias('vj.crossfade', 'vj.rig.crossfade'); alias('vj.fx', 'vj.rig.fx'); alias('vj.hue', 'vj.rig.hue'); alias('vj.speed', 'vj.rig.speed');
alias('explorer.tool', 'eden.explorer.tool tool'); alias('explorer.visor', 'eden.explorer.visor visor'); alias('explorer.portals', 'eden.explorer.portals portal.mode portals');
alias('quality', 'render.quality'); alias('world.next', 'world.random travel.random'); alias('world.travel', 'travel eden.world.travel');
alias('toast', 'notify'); alias('print', 'log'); alias('synth.bpm', 'eden.synth.bpm bpm'); alias('synth.volume', 'eden.synth.volume volume');
alias('synth.patch', 'eden.synth.patch patch'); alias('synth.mode', 'eden.synth.mode scale');

// --------------------------------------------------------------------------------------- parser

/** Cut a `#` or `//` comment that is outside single/double quoted strings. */
function stripComment(line: string): string {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = ''; }
    else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '#' || (ch === '/' && line[i + 1] === '/')) return line.slice(0, i);
  }
  return line;
}

function literal(raw: string, index: number): Literal {
  const text = raw.trim();
  const at = `argument ${index + 1}`;
  if (text === '') throw new DslError(`${at} is empty.`);
  const first = text[0];
  if (first === '"' || first === "'") {
    if (text.length < 2 || text[text.length - 1] !== first) throw new DslError(`${at}: unterminated string.`);
    let out = '';
    for (let i = 1; i < text.length - 1; i++) {
      const ch = text[i];
      if (ch === first) throw new DslError(`${at}: unexpected quote inside string (escape it with \\${first}).`);
      if (ch !== '\\') { out += ch; continue; }
      const esc = text[++i];
      if (i >= text.length - 1) throw new DslError(`${at}: dangling escape in string.`);
      const unescaped = ESCAPES.get(esc);
      if (unescaped === undefined) throw new DslError(`${at}: unknown escape "\\${esc}".`);
      out += unescaped;
    }
    return out;
  }
  if (text === 'true' || text === 'false') return text === 'true';
  if (NUMBER_RE.test(text)) { const value = Number(text); if (Number.isFinite(value)) return value; }
  throw new DslError(`${at}: expected a quoted string, number or boolean, got "${text}".`);
}

function parseArgs(text: string): Literal[] {
  const args: Literal[] = [];
  if (!text.trim()) return args;
  let current = '', quote = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      current += ch;
      if (ch === '\\' && i + 1 < text.length) current += text[++i];
      else if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") { quote = ch; current += ch; }
    else if (ch === ',') { args.push(literal(current, args.length)); current = ''; }
    else current += ch;
  }
  if (quote) throw new DslError('Unterminated string argument.');
  args.push(literal(current, args.length));
  return args;
}

function parseStatement(code: string, line: number): Statement {
  const open = code.indexOf('(');
  if (open < 0) throw new DslError('Expected command(args) — one statement per line.');
  const name = code.slice(0, open).trim();
  if (!NAME_RE.test(name)) throw new DslError(name ? `Invalid command name "${name}".` : 'Missing command name before "(".');
  if (!code.endsWith(')')) throw new DslError('Missing closing ")" — one statement per line.');
  const command = ALIASES.get(name);
  if (!command) throw new DslError(`Unknown command "${name}" — see getReference().`);
  return { line, command, args: parseArgs(code.slice(open + 1, -1)) };
}

// ------------------------------------------------------------------------------------ validator

function errorText(err: unknown): string { return err instanceof Error ? err.message : String(err); }
function expectArgs(c: string, a: readonly Literal[], n: number): void { if (a.length !== n) throw new DslError(`${c} expects ${n} argument${n === 1 ? '' : 's'}, got ${a.length}.`); }
function num(v: Literal, label: string): number { if (typeof v !== 'number' || !Number.isFinite(v)) throw new DslError(`${label} must be a finite number.`); return v; }
function int(v: Literal, label: string): number { const n = num(v, label); if (!Number.isInteger(n)) throw new DslError(`${label} must be an integer, got ${n}.`); return n; }
function str(v: Literal, label: string): string { if (typeof v !== 'string') throw new DslError(`${label} must be a quoted string.`); return v; }
function flag(v: Literal, label: string, on: readonly string[], off: readonly string[]): boolean {
  if (typeof v === 'boolean') return v;
  const word = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (on.includes(word)) return true;
  if (off.includes(word)) return false;
  throw new DslError(`${label} must be true/false or one of ${[...on, ...off].map((w) => `"${w}"`).join(' | ')}.`);
}
function oneOf<T extends string>(value: string, allowed: readonly T[]): T | null {
  for (const item of allowed) if (item === value) return item;
  return null;
}

interface Adjusted { value: number; note: string; }
function adjusted(value: number, note: string): Adjusted { return { value, note }; }
function wrapInt(n: number, count: number): Adjusted { const value = ((n % count) + count) % count; return adjusted(value, value === n ? '' : `wrapped from ${n}`); }
function wrapDeg(n: number): Adjusted { const value = ((n % 360) + 360) % 360; return adjusted(value, value === n ? '' : `wrapped from ${n}`); }
function clampNum(n: number, lo: number, hi: number): Adjusted { const value = Math.min(hi, Math.max(lo, n)); return adjusted(value, value === n ? '' : `clamped from ${n}`); }
function noted(summary: string, ...notes: string[]): string {
  const note = notes.filter((item) => item.length > 0).join(', ');
  return note ? `${summary} (${note})` : summary;
}
function fmt(n: number): string { return String(Math.round(n * 1000) / 1000); }
function preview(text: string, max: number): string { return text.length > max ? `${text.slice(0, max - 1)}…` : text; }

/** Validate one parsed statement and build its deferred host call. Never touches the host. */
function compile(st: Statement): NativeOp {
  const { command: cmd, args, line } = st;
  const make = (summary: string, run: (host: NativeCodeHost) => void, info?: string): NativeOp => ({ line, summary, run, info });
  switch (cmd) {
    case 'visual.preset': expectArgs(cmd, args, 1); {
      const p = wrapInt(int(args[0], 'preset index'), VISUAL_NAMES.length);
      return make(noted(`visual.preset → ${p.value} · ${VISUAL_NAMES[p.value]}`, p.note), (h) => h.setVisualPreset(p.value));
    }
    case 'visual.hue': expectArgs(cmd, args, 1); {
      const p = wrapDeg(num(args[0], 'hue'));
      return make(noted(`visual.hue → ${fmt(p.value)}°`, p.note), (h) => h.setVisualHue(p.value));
    }
    case 'visual.speed': expectArgs(cmd, args, 1); {
      const p = clampNum(num(args[0], 'speed'), 0, 1);
      return make(noted(`visual.speed → ${fmt(p.value)}`, p.note), (h) => h.setVisualSpeed(p.value));
    }
    case 'vj.mode': expectArgs(cmd, args, 1); {
      const on = flag(args[0], 'vj.mode', ['on', 'vj', 'rig', 'true'], ['off', 'lab', 'visual', 'false']);
      return make(`vj.mode → ${on ? 'VJ rig' : 'Visual Lab'}`, (h) => h.setVjActive(on));
    }
    case 'vj.rig.on': expectArgs(cmd, args, 0); return make('vj.rig.on → VJ rig active', (h) => h.setVjActive(true));
    case 'vj.rig.off': expectArgs(cmd, args, 0); return make('vj.rig.off → Visual Lab active', (h) => h.setVjActive(false));
    case 'vj.deck': expectArgs(cmd, args, 2); {
      const deck = str(args[0], 'deck').trim().toUpperCase();
      if (deck !== 'A' && deck !== 'B') throw new DslError('deck must be "A" or "B".');
      const p = wrapInt(int(args[1], 'deck preset index'), DECK_NAMES.length);
      return make(noted(`vj.deck ${deck} → ${p.value} · ${DECK_NAMES[p.value]}`, p.note), (h) => h.setVjDeck(deck, p.value));
    }
    case 'vj.crossfade': expectArgs(cmd, args, 1); {
      const p = clampNum(num(args[0], 'crossfade'), 0, 1);
      return make(noted(`vj.crossfade → ${fmt(p.value)}`, p.note), (h) => h.setVjCrossfade(p.value));
    }
    case 'vj.fx': expectArgs(cmd, args, 1); {
      const index = int(args[0], 'FX pad index');
      if (index < 0 || index >= FX_NAMES.length) throw new DslError(`vj.fx index must be 0..${FX_NAMES.length - 1} (${FX_NAMES.map((n, i) => `${i} ${n}`).join(', ')}), got ${index}.`);
      return make(`vj.fx → ${index} · ${FX_NAMES[index]} pulse`, (h) => h.pulseVjFx(index));
    }
    case 'vj.hue': expectArgs(cmd, args, 1); {
      const p = wrapDeg(num(args[0], 'hue'));
      return make(noted(`vj.hue → ${fmt(p.value)}°`, p.note), (h) => h.setVjHue(p.value));
    }
    case 'vj.speed': expectArgs(cmd, args, 1); {
      const p = clampNum(num(args[0], 'speed'), 0, 4);
      return make(noted(`vj.speed → ${fmt(p.value)}×`, p.note), (h) => h.setVjSpeed(p.value));
    }
    case 'explorer.tool': expectArgs(cmd, args, 1); {
      const p = wrapInt(int(args[0], 'tool index'), TOOL_NAMES.length);
      return make(noted(`explorer.tool → ${p.value} · ${TOOL_NAMES[p.value]}`, p.note), (h) => h.selectTool(p.value));
    }
    case 'explorer.visor': expectArgs(cmd, args, 1); {
      const on = flag(args[0], 'explorer.visor', ['on', 'true'], ['off', 'false']);
      return make(`explorer.visor → ${on ? 'on' : 'off'}`, (h) => h.setVisor(on));
    }
    case 'explorer.portals': expectArgs(cmd, args, 1); {
      const p = wrapInt(int(args[0], 'portal mode index'), PORTAL_NAMES.length);
      return make(noted(`explorer.portals → ${p.value} · ${PORTAL_NAMES[p.value]}`, p.note), (h) => h.setPortalGunMode(p.value));
    }
    case 'quality': expectArgs(cmd, args, 1); {
      const id = oneOf(str(args[0], 'quality').trim().toLowerCase(), QUALITY_IDS);
      if (!id) throw new DslError(`quality must be one of ${QUALITY_IDS.map((q) => `"${q}"`).join(', ')}.`);
      return make(`quality → ${id}`, (h) => h.setQuality(id));
    }
    case 'world.next': expectArgs(cmd, args, 0); return make('world.next → random other world', (h) => h.nextWorld());
    case 'world.travel': expectArgs(cmd, args, 1); {
      const id = str(args[0], 'world id').trim();
      if (!WORLD_ID_RE.test(id)) throw new DslError('world.travel needs a world id like "across-the-sea-of-ice" (letters, digits, "-" or "_", max 96 chars).');
      return make(`world.travel → "${id}"`, (h) => h.travelWorld(id));
    }
    case 'toast': expectArgs(cmd, args, 1); {
      const message = str(args[0], 'toast message').trim();
      if (!message) throw new DslError('toast message must not be empty.');
      const text = preview(message, TOAST_MAX);
      return make(`toast → "${text}"`, (h) => h.toast(text));
    }
    case 'print': expectArgs(cmd, args, 1);
      return make('', () => undefined, preview(str(args[0], 'print text'), PRINT_MAX));
    case 'synth.bpm': expectArgs(cmd, args, 1); {
      const raw = num(args[0], 'bpm');
      const rounded = Math.round(raw);
      const p = clampNum(rounded, 40, 140);
      return make(noted(`synth.bpm → ${p.value}`, rounded !== raw ? `rounded from ${raw}` : '', p.note), (h) => h.setSynthBpm(p.value));
    }
    case 'synth.volume': expectArgs(cmd, args, 1); {
      const p = clampNum(num(args[0], 'volume'), 0, 1);
      return make(noted(`synth.volume → ${fmt(p.value)}`, p.note), (h) => h.setSynthVolume(p.value));
    }
    case 'synth.patch': expectArgs(cmd, args, 1); {
      const p = wrapInt(int(args[0], 'synth patch index'), PATCH_NAMES.length);
      return make(noted(`synth.patch → ${p.value} · ${PATCH_NAMES[p.value]}`, p.note), (h) => h.setSynthPatch(p.value));
    }
    case 'synth.mode': expectArgs(cmd, args, 1); {
      const mode = oneOf(str(args[0], 'synth scale/mode').trim().toLowerCase(), SYNTH_MODE_IDS);
      if (!mode) throw new DslError(`synth.mode must be one of ${SYNTH_MODE_IDS.map((m) => `"${m}"`).join(', ')}.`);
      return make(`synth.mode → ${mode}`, (h) => h.setSynthMode(mode));
    }
  }
  throw new DslError(`Unknown command "${cmd}".`);
}

// -------------------------------------------------------------------------------------- runtime

export class NativeCodeLab {
  private readonly host: NativeCodeHost;
  private readonly slots: string[] = Array.from({ length: NATIVE_CODE_SLOTS }, () => '');
  private source = '';

  constructor(host: NativeCodeHost) { this.host = host; }

  /** Parse + validate the whole program, then (only if valid) apply it in line order to the host. */
  run(source: string): CodeRunResult {
    this.source = source;
    const lines = source.split(/\r\n|\r|\n/);
    const ops: NativeOp[] = [];
    const errors: CodeMessage[] = [];
    for (let i = 0; i < lines.length; i++) {
      const code = stripComment(lines[i]).trim();
      if (!code) continue;
      try { ops.push(compile(parseStatement(code, i + 1))); }
      catch (err) { errors.push({ line: i + 1, level: 'error', text: errorText(err) }); }
    }
    if (errors.length > 0) return { ok: false, messages: errors, commands: 0 }; // host untouched
    const messages: CodeMessage[] = [];
    let commands = 0;
    for (const op of ops) {
      try { op.run(this.host); }
      catch (err) {
        messages.push({ line: op.line, level: 'error', text: `Host failed: ${errorText(err)}` });
        return { ok: false, messages, commands };
      }
      commands++;
      messages.push({ line: op.line, level: op.info === undefined ? 'ok' : 'info', text: op.info ?? op.summary });
    }
    if (ops.length === 0) messages.push({ line: 1, level: 'info', text: 'Empty program — nothing to apply.' });
    return { ok: true, messages, commands };
  }

  /** 8 native TSL/EDEN example programs; all are valid against a complete NativeCodeHost. */
  getExamples(): CodeExample[] { return EXAMPLES.map((example) => ({ ...example })); }
  /** All 23 canonical DSL commands: runnable signature sample + aliases and ranges in description. */
  getReference(): CodeReferenceItem[] { return REFERENCE.map((item) => ({ ...item })); }
  /** Current source buffer: latest run() input, loadSlot() result or restored source. */
  getSource(): string { return this.source; }
  /** Copy of the 8 zero-based slots. */
  getSlots(): string[] { return this.slots.slice(); }

  /** Store source (default: current buffer) in slot n (0..7); invalid n throws RangeError. */
  saveSlot(n: number, source: string = this.source): void { this.slots[this.checkSlot(n)] = source; }
  /** Copy slot n (0..7) into the buffer and return it. Does NOT run it: use run(loadSlot(n)). */
  loadSlot(n: number): string { const source = this.slots[this.checkSlot(n)]; this.source = source; return source; }
  /** JSON snapshot {format, version, source, slots}; no host state is included. */
  serialize(): string { return JSON.stringify({ format: LAB_FORMAT, version: LAB_VERSION, source: this.source, slots: this.slots }); }

  /** Restore a serialize() snapshot; false (and no change) when the JSON or its shape is invalid. */
  restore(json: string): boolean {
    let data: unknown;
    try { data = JSON.parse(json); } catch { return false; }
    if (typeof data !== 'object' || data === null) return false;
    const record = data as Record<string, unknown>;
    if (record.format !== LAB_FORMAT || record.version !== LAB_VERSION || typeof record.source !== 'string') return false;
    if (!Array.isArray(record.slots)) return false;
    const incoming: unknown[] = record.slots;
    if (incoming.length !== NATIVE_CODE_SLOTS) return false;
    const slots: string[] = [];
    for (const value of incoming) { if (typeof value !== 'string') return false; slots.push(value); }
    this.source = record.source;
    this.slots.splice(0, this.slots.length, ...slots);
    return true;
  }

  private checkSlot(n: number): number {
    if (!Number.isInteger(n) || n < 0 || n >= NATIVE_CODE_SLOTS) throw new RangeError(`Slot ${n} does not exist — use 0..${NATIVE_CODE_SLOTS - 1}.`);
    return n;
  }
}

// ------------------------------------------------------------------------------ reference table

const REFERENCE: readonly CodeReferenceItem[] = [
  { name: 'visual.preset', signature: 'visual.preset(2)', description: 'Switch the Visual Lab TSL preset: 0 Aurora Drift, 1 Ion Storm, 2 Neon Tunnel, 3 Liquid Mirror, 4 Event Horizon, 5 Kaleido Bloom. Integer wraps modulo 6. Aliases: preset, eden.visual.preset.' },
  { name: 'visual.hue', signature: 'visual.hue(318)', description: 'Rotate the Visual Lab palette in degrees; wraps into 0..360. Alias: eden.visual.hue.' },
  { name: 'visual.speed', signature: 'visual.speed(0.42)', description: 'Visual Lab speed as normalised 0..1, clamped (VisualLab.setSpeed maps it to 0.18..2.35×). Alias: eden.visual.speed.' },
  { name: 'vj.mode', signature: 'vj.mode("vj")', description: 'Switch the native screen mode: true/"vj"/"on"/"rig" activates the VJ rig; false/"lab"/"off"/"visual" returns to Visual Lab. Calls setVjActive. Aliases: vj.rig.mode, vj.active.' },
  { name: 'vj.rig.on', signature: 'vj.rig.on()', description: 'Activate the dual-deck VJ rig (setVjActive(true)); no arguments. Alias: vj.on.' },
  { name: 'vj.rig.off', signature: 'vj.rig.off()', description: 'Return to the Visual Lab (setVjActive(false)); no arguments. Alias: vj.off.' },
  { name: 'vj.deck', signature: 'vj.rig.deck("A", 4)', description: 'Load VJ deck A or B (case-insensitive): 0 Plasma, 1 Tunnel, 2 Kaleido, 3 Liquid, 4 Starfield, 5 Grid, 6 Vortex, 7 Ripple. Integer wraps modulo 8. Alias: vj.deck.' },
  { name: 'vj.crossfade', signature: 'vj.rig.crossfade(0.5)', description: 'Crossfade the decks: 0 = A only, 1 = B only; clamped 0..1. Alias: vj.crossfade.' },
  { name: 'vj.fx', signature: 'vj.rig.fx(1)', description: 'Pulse a native VJ FX pad; integer 0..7 only (no wrap): 0 Strobe, 1 Glitch, 2 Chroma, 3 Freeze, 4 Kaleido, 5 Zoom, 6 Invert, 7 Flare. Alias: vj.fx.' },
  { name: 'vj.hue', signature: 'vj.rig.hue(120)', description: 'Rotate the VJ palette in degrees; wraps into 0..360. Alias: vj.hue.' },
  { name: 'vj.speed', signature: 'vj.rig.speed(1.4)', description: 'Deck clock multiplier, clamped 0..4. Alias: vj.speed.' },
  { name: 'explorer.tool', signature: 'explorer.tool(6)', description: 'Select the native exosuit tool: 0 Hands, 1 Energy Orb, 2 Wrist Grapple, 3 Holo-Scanner, 4 Crystal Builder, 5 Visor, 6 Portal Gun, 7 Voxel Multi-Tool. Integer wraps modulo 8. Aliases: eden.explorer.tool, tool.' },
  { name: 'explorer.visor', signature: 'explorer.visor(true)', description: 'Toggle the explorer spectral visor overlay through host.setVisor; accepts true/false/"on"/"off". Aliases: eden.explorer.visor, visor.' },
  { name: 'explorer.portals', signature: 'explorer.portals(3)', description: 'Select the Portal Gun mode: 0 Dimension Hop, 1 Planet Clash, 2 Portal × Portal, 3 Twin A↔B, 4 Reality Anomaly, 5 Citadel Cluster. Integer wraps modulo 6. Aliases: eden.explorer.portals, portal.mode, portals.' },
  { name: 'quality', signature: 'quality("ultra")', description: 'Switch render quality tier through host.setQuality: "balanced", "ultra" or "performance" (case-insensitive). Alias: render.quality.' },
  { name: 'world.next', signature: 'world.next()', description: 'Ask the host to travel to a random other world (the native gate jump, main.ts openGateTravel); no arguments. Aliases: world.random, travel.random.' },
  { name: 'world.travel', signature: 'world.travel("across-the-sea-of-ice")', description: 'Ask the host to travel to a specific atlas world id (letters, digits, "-" or "_"; max 96 chars). Aliases: travel, eden.world.travel.' },
  { name: 'toast', signature: 'toast("Native TSL deck armed")', description: 'Show a toast via host.toast. Message is trimmed, must be non-empty, and is cut to 180 characters. Alias: notify.' },
  { name: 'print', signature: 'print("TSL decks armed")', description: 'Write an info line to the run result without calling the host. Text is cut to 400 characters. Alias: log.' },
  { name: 'synth.bpm', signature: 'synth.bpm(110)', description: 'Set the Planet Synth tempo in BPM: rounded, then clamped to 40..140. Aliases: eden.synth.bpm, bpm.' },
  { name: 'synth.volume', signature: 'synth.volume(0.62)', description: 'Set the Planet Synth master volume, clamped 0..1. Aliases: eden.synth.volume, volume.' },
  { name: 'synth.patch', signature: 'synth.patch(1)', description: 'Load a Planet Synth patch: 0 Deep Eden, 1 Glass Canopy, 2 Iron Pulse. Integer wraps modulo 3. Aliases: eden.synth.patch, patch.' },
  { name: 'synth.mode', signature: 'synth.mode("lydian")', description: 'Choose the Planet Synth scale / mode: "dorian", "phrygian", "lydian" or "hirajoshi" (case-insensitive). Aliases: eden.synth.mode, scale.' },
];

// ------------------------------------------------------------------------------- example table

const EXAMPLES: readonly CodeExample[] = [
  { name: 'Aurora lab warm-up', source: '# EDEN // Visual Lab — native TSL noise curtains\neden.visual.preset(0)      // 0 Aurora Drift\nvisual.hue(318)\nvisual.speed(0.42)         // normalised 0..1 → about 1.09×\nvj.mode("lab")\ntoast("Aurora Drift primed")' },
  { name: 'Dual-deck VJ rig', source: '// NativeVJ — two TSL decks crossfaded in one shader\nvj.rig.on()\nvj.rig.deck("A", 0)        // Plasma\nvj.rig.deck("B", 2)        // Kaleido\nvj.rig.crossfade(0.35)\nvj.rig.hue(120)\nvj.rig.speed(1.4)\nvj.rig.fx(1)               // Glitch pulse' },
  { name: 'Portal Gun field kit', source: '// Explorer exosuit — tool, visor, portal modes, render tier\neden.explorer.tool(6)      // Portal Gun\nexplorer.visor(true)\nexplorer.portals(3)        // TWIN A↔B\nquality("ultra")\ntoast("Portal Gun primed")' },
  { name: 'Synth-driven Liquid Mirror', source: '# Planet Synth signal drives the TSL uniforms\nsynth.mode("lydian")\nsynth.patch(1)             // Glass Canopy\nsynth.bpm(110)\nsynth.volume(0.62)\nvisual.preset(3)           // Liquid Mirror\nvisual.speed(0.75)\nvj.rig.on()\nvj.rig.deck("A", 5)        // Grid\nvj.rig.deck("B", 6)        // Vortex\nvj.rig.crossfade(0.5)' },
  { name: 'Kaleido Bloom burst', source: '// Six-fold chromatic flower, then pulse native FX pads\nvisual.preset(5)\nvisual.hue(280)\nvj.rig.on()\nvj.rig.deck("A", 2)        // Kaleido\nvj.rig.deck("B", 7)        // Ripple\nvj.rig.crossfade(0.25)\nvj.rig.fx(4)               // Kaleido fold\nvj.rig.fx(7)               // Flare\nprint("TSL decks armed")' },
  { name: 'Atlas jump — Sea of Ice', source: '// Cross the atlas through the host travel callback\nquality("balanced")\nvisual.preset(4)           // Event Horizon\nvisual.hue(28)\nexplorer.tool(5)           // Visor\nexplorer.visor("on")\nworld.travel("across-the-sea-of-ice")' },
  { name: 'Performance pass', source: '// Calm decks, lights-out lab, low-latency render tier\nquality("performance")\nvj.rig.off()\nvisual.preset(1)           // Ion Storm\nvisual.speed(0.3)\nexplorer.tool(0)           // Hands\nworld.next()               // host jumps to a random other world' },
  { name: 'Aliases & ranges', source: '// Long and short names are equivalent; numbers are normalised\npreset(8)                  // wraps to 2 · Neon Tunnel\nvj.rig.deck("b", 11)       // wraps to 3 · Liquid\nvj.crossfade(1.7)          // clamps to 1\nvj.fx(0)                   // Strobe pulse\nexplorer.visor(false)\nportal.mode(7)             // wraps to 1 · PLANET CLASH\nbpm(220)                   // clamps to 140\nprint("Ranges are safe by design")' },
];
