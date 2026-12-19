import type { AtlasWorld } from '../data/atlas';
import { clamp, hashString, lerp } from './noise';

export interface WorldTheme {
  id: string;
  name: string;
  line: string;
  kicker: string;
  biome: string;
  byline: string;
  isPortal: boolean;
  weirdness: number;
  /** A one-line palette preview used by the Atlas detail card. */
  preview: string[];
  accentCss: string;
  accentRgb: string;
  /** Sky + atmosphere */
  zenith: string;
  horizon: string;
  skyLow: string;
  sunTint: string;
  fog: string;
  sunColor: string;
  sunIntensity: number;
  ambient: string;
  ambientIntensity: number;
  sunDir: [number, number, number];
  exposure: number;
  /** Ground materials */
  groundLow: string;
  groundMid: string;
  groundHigh: string;
  rock: string;
  dry: string;
  crystalA: string;
  crystalB: string;
  waterDeep: string;
  waterShallow: string;
  waterHighlight: string;
  /** Terrain generation */
  seed: number;
  frequency: number;
  hillAmount: number;
  ridgeAmount: number;
  detailAmount: number;
  waterLevel: number;
  crystalCount: number;
  /** Post */
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  /** Runtime computed ground height at the spawn (used by Explorer). */
  spawnHeight?: number;
}

export const EDEN_WORLD: AtlasWorld = {
  id: 'eden',
  name: 'Planet Eden',
  category: 'wilderness',
  displayCategory: 'wonders',
  weirdness: 0.32,
  line: 'The original living world — now rendered in WebGPU. Walk the luminous highlands and step through the gate.',
  band: 4,
  tone: [0.455, 0.08],
  byline: 'EDEN // HYDRA · home world',
  available: true,
};

const BIOME_BY_CATEGORY: Record<string, string> = {
  wilderness: 'Verdant Wilds',
  books: 'Storyreach',
  artists: 'Dreamfield',
  city: 'Neon Sprawl',
  bizarre: 'Strange Garden',
  ocean: 'Tidal Expanse',
  interior: 'Hollow Atrium',
  alien: 'Xeno Steppe',
  domestic: 'Quiet Hearth',
  media: 'Silver Screen',
  sky: 'Skyward Drift',
  'ai-in-jokes': 'Pun Dimension',
  prehistoric: 'Deep Time',
  wonders: 'Wonderland',
};

/**
 * A few hand-tuned hues for headline portals so a name like "Amber Reticulum"
 * actually lands in amber rather than whatever its source tone happened to be.
 */
const HUE_OVERRIDES: Record<string, { hue: number; accent?: number }> = {
  'aurora-fjord': { hue: 0.55, accent: 0.8 },
  'neon-monsoon': { hue: 0.87, accent: 0.52 },
  'amber-reticulum': { hue: 0.08, accent: 0.53 },
  'across-the-sea-of-ice': { hue: 0.605, accent: 0.86 },
  'after-rain-the-whales': { hue: 0.55, accent: 0.93 },
  'after-the-sixth-sun': { hue: 0.095, accent: 0.58 },
  'airbrush-black-hole': { hue: 0.79, accent: 0.95 },
  'orbit-dawn': { hue: 0.06, accent: 0.55 },
  'redwood-dawn': { hue: 0.035, accent: 0.1 },
  glowwood: { hue: 0.73, accent: 0.5 },
  'the-throat': { hue: 0.99, accent: 0.08 },
  'the-street-goes-up': { hue: 0.69, accent: 0.97 },
  'fire-in-the-sand-sea': { hue: 0.025, accent: 0.09 },
};

const BIOME_OVERRIDES: Record<string, string> = {
  'aurora-fjord': 'Polar Night Fjord',
  'neon-monsoon': 'Neon Rain Quarter',
  'amber-reticulum': 'Living River',
  'across-the-sea-of-ice': 'Sea of Ice',
  'after-rain-the-whales': 'Whale Avenue',
  'after-the-sixth-sun': 'Sixth Sun Desert',
  'airbrush-black-hole': 'Accretion Gate',
  'orbit-dawn': 'Orbital Sunrise',
  'redwood-dawn': 'Redwood Dawn',
  glowwood: 'Fibre-Optic Willow',
  'the-throat': 'The Throat',
  'the-street-goes-up': 'The Street Goes Up',
  'fire-in-the-sand-sea': 'Lava Dunes',
};

function wrapHue(h: number): number {
  return ((h % 1) + 1) % 1;
}

function hslToHex(hue: number, sat: number, light: number): string {
  const h = wrapHue(hue);
  const s = clamp(sat, 0, 1);
  const l = clamp(light, 0, 1);
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function rgbTriplet(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

export function makeTheme(world: AtlasWorld): WorldTheme {
  const isEden = world.id === 'eden';
  const seed = isEden ? 0xed3a17 : hashString(world.id);
  const weirdness = clamp(world.weirdness, 0, 1);
  const band = clamp(world.band || 3, 1, 5);
  const rand01 = (seed % 10000) / 10000;

  // Scramble the source tone around the full colour wheel (golden-ratio
  // sequence) so the 477 worlds do not all collapse into Eden's teal range.
  const scrambledHue = wrapHue(world.tone[0] * 1.6180339887 + world.tone[1] * 0.23 + rand01 * 0.07);
  const override = HUE_OVERRIDES[world.id];
  const hue = isEden ? 0.455 : (override?.hue ?? scrambledHue);
  // A near-complementary secondary hue gives every world a coloured rim light,
  // crystal counterpoint and portal accent; headline worlds can override it.
  const accentHue = isEden ? 0.87 : wrapHue(override?.accent ?? hue + 0.43 + (rand01 - 0.5) * 0.22);
  const warmHue = wrapHue(hue + 0.55);

  // The dark, rich end of the palette is intentionally kept low-luminance so
  // the neon accents and bloom stay readable behind UI glass.
  const zenith = hslToHex(hue + 0.035, 0.48 + weirdness * 0.12, 0.07 + rand01 * 0.027);
  const horizon = hslToHex(hue + 0.015, 0.55 + weirdness * 0.2, 0.34 + band * 0.012);
  const skyLow = hslToHex(hue - 0.02, 0.5, 0.16);
  const sunTint = hslToHex(lerp(warmHue, 0.105, 0.55), 0.9, 0.76);
  const fog = hslToHex(hue + 0.02, 0.52, 0.2);
  const sunColor = hslToHex(0.105 + (hue - 0.45) * 0.08, 0.72, 0.78);
  const ambient = hslToHex(hue + 0.5, 0.4, 0.52);

  const groundLow = hslToHex(hue + 0.06, 0.5, 0.12 + rand01 * 0.02);
  const groundMid = hslToHex(hue + 0.015, 0.44 + weirdness * 0.1, 0.23 + band * 0.008);
  const groundHigh = hslToHex(hue - 0.02, 0.34, 0.4 + band * 0.012);
  const rock = hslToHex(hue + 0.09, 0.18, 0.22);
  const dry = hslToHex(wrapHue(hue + 0.3), 0.42, 0.34);
  const crystalA = hslToHex(wrapHue(hue + 0.03), 0.95, 0.64);
  const crystalB = hslToHex(accentHue, 0.9, 0.66);
  const waterDeep = hslToHex(hue + 0.03, 0.72, 0.09);
  const waterShallow = hslToHex(hue + 0.07, 0.78, 0.32);
  const waterHighlight = hslToHex(wrapHue(hue + 0.07), 0.9, 0.74);

  const accentCss = hslToHex(accentHue, 0.92, 0.7);

  const sunAzimuth = isEden ? -0.5 : (rand01 - 0.5) * 1.7;
  const sunElevation = 0.55 + (1 - weirdness) * 0.25;
  const sunDir: [number, number, number] = [
    Math.sin(sunAzimuth) * Math.cos(sunElevation),
    Math.sin(sunElevation),
    -Math.cos(sunAzimuth) * Math.cos(sunElevation),
  ];

  const biomeBase = BIOME_BY_CATEGORY[world.displayCategory] ?? 'Unknown Terrain';
  const biome = isEden ? 'Luminous Highland' : (BIOME_OVERRIDES[world.id] ?? `${biomeBase} · B${band}`);

  const line = world.line || 'An uncharted world waits on the other side of the gate.';

  return {
    id: world.id,
    name: world.name,
    line,
    kicker: isEden ? 'HOME WORLD · PLANET EDEN' : `PORTAL SEED · ${world.displayCategory.toUpperCase()} · BAND ${band}`,
    biome,
    byline: world.byline ?? '',
    isPortal: !isEden,
    weirdness,
    preview: [accentCss, horizon, crystalB, waterShallow, sunTint],
    accentCss,
    accentRgb: rgbTriplet(accentCss),
    zenith,
    horizon,
    skyLow,
    sunTint,
    fog,
    sunColor,
    sunIntensity: 3.2 + (1 - weirdness) * 0.9,
    ambient,
    ambientIntensity: 0.62,
    sunDir,
    exposure: 1.02 + rand01 * 0.12,
    groundLow,
    groundMid,
    groundHigh,
    rock,
    dry,
    crystalA,
    crystalB,
    waterDeep,
    waterShallow,
    waterHighlight,
    seed,
    frequency: 0.0135 + weirdness * 0.0065,
    hillAmount: isEden ? 12 : 9 + weirdness * 9,
    ridgeAmount: isEden ? 27 : 19 + band * 2.5 + weirdness * 15,
    detailAmount: 0.55 + weirdness * 0.85,
    waterLevel: isEden ? -1.6 : -2.2 + (rand01 - 0.5) * 1.6,
    crystalCount: isEden ? 150 : 72 + Math.round((1 - weirdness) * 100),
    bloomStrength: isEden ? 0.56 : 0.44 + weirdness * 0.26,
    bloomRadius: 0.62,
    bloomThreshold: 0.55,
  };
}

/** Stable, pleasant accent colours for UI preview / warp screens. */
export function themeCssVars(theme: WorldTheme): Record<string, string> {
  return {
    '--warp-rgb': theme.accentRgb,
  };
}
