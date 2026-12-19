export interface AtlasWorld {
  id: string;
  name: string;
  category: string;
  displayCategory: string;
  weirdness: number;
  line: string;
  band: number;
  tone: [number, number];
  byline: string;
  available: boolean;
  book?: string;
  author?: string;
  screen?: string;
  screenYear?: number;
  screenKind?: string;
  calm?: number;
  opener?: string;
  after?: string;
  set?: string;
  place?: string;
  year?: number;
  wonder?: string;
  media?: string;
  voxelMasterpiece?: boolean;
}

export interface PortalJourney {
  id: string;
  title: string;
  line: string;
  worlds: string[];
  availableWorlds: string[];
}

export interface PortalManifest {
  worlds: AtlasWorld[];
  journeys: PortalJourney[];
  rides?: { id: string; name: string }[];
  companions?: { id: string; name: string }[];
  styles?: { id: string; name: string }[];
}

export const CATEGORY_ORDER = [
  'wilderness',
  'ocean',
  'sky',
  'alien',
  'city',
  'interior',
  'books',
  'media',
  'artists',
  'bizarre',
  'domestic',
  'prehistoric',
  'ai-in-jokes',
  'wonders',
];

export const CATEGORY_LABELS: Record<string, string> = {
  wilderness: 'Wilderness',
  ocean: 'Ocean',
  sky: 'Sky',
  alien: 'Alien',
  city: 'City',
  interior: 'Interior',
  books: 'Books',
  media: 'Screen',
  artists: 'Artists',
  bizarre: 'Bizarre',
  domestic: 'Domestic',
  prehistoric: 'Deep Time',
  'ai-in-jokes': 'AI in Jokes',
  wonders: 'Wonders',
};

let manifestPromise: Promise<PortalManifest> | null = null;

export function loadAtlas(): Promise<PortalManifest> {
  if (!manifestPromise) {
    manifestPromise = fetch(new URL('atlas/manifest.json', document.baseURI).href, { cache: 'force-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`Portal manifest request failed (${res.status})`);
        return res.json() as Promise<PortalManifest>;
      })
      .then((manifest) => {
        if (!manifest || !Array.isArray(manifest.worlds)) throw new Error('Portal manifest has an unexpected shape.');
        return manifest;
      });
  }
  return manifestPromise;
}

export function thumbUrl(world: Pick<AtlasWorld, 'id'>): string {
  return new URL(`atlas/thumbs/${world.id}.jpg`, document.baseURI).href;
}

export function searchText(world: AtlasWorld): string {
  return [
    world.name,
    world.id,
    world.line,
    world.byline,
    world.displayCategory,
    world.category,
    CATEGORY_LABELS[world.displayCategory] ?? '',
    world.book ?? '',
    world.author ?? '',
    world.screen ?? '',
    world.place ?? '',
    world.set ?? '',
    world.wonder ?? '',
  ]
    .join(' ')
    .toLowerCase();
}
