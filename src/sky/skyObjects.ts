/** Catàleg del visor. Només es carrega quan s'obre «Troba'l al cel». */
import { AstroTime, Body, Illumination, Rotation_EQJ_HOR } from 'astronomy-engine';
import { BODIES, bodyById, CATALOG, type SkyTarget } from '../astro/bodies';
import { CONSTELLATIONS } from '../astro/constellations';
import rows from '../data/sky-stars.json';
import { toHorizontal } from './constelSky';
import { ISS_ID, issState } from './iss';
import { MILKY_WAY_ID } from './milkyway';
import { enuFromHorizontal, type Vec3 } from './orientation';
import { horizontalOf, observerOf, type Horizontal, type Place } from './sky';

export type SkyObjectKind = 'sol' | 'lluna' | 'planeta' | 'cometa' | 'estel' | 'cel profund' | 'iss';
export interface SkyObject {
  id: string;
  name: string;
  kind: SkyObjectKind;
  pos: Horizontal;
  /** Vector unitari precalculat per evitar trigonometria a cada fotograma. */
  direction: Vec3;
  /** Magnitud aparent desconeguda per als cometes. */
  mag: number | null;
  color: string;
}

// Vincula les fitxes de Cosmos amb el catàleg HYG sense duplicar cap estrella.
const profiles: Record<number, string> = {
  71683: 'alpha-cen', 32349: 'sirius', 30438: 'canopus', 69673: 'arcturus',
  91262: 'vega', 24608: 'capella', 24436: 'rigel', 37279: 'procyon',
  27989: 'betelgeuse', 97649: 'altair', 21421: 'aldebaran', 80763: 'antares',
  65474: 'spica', 37826: 'pollux', 102098: 'deneb', 11767: 'polaris',
};
const localNames: Record<number, string> = { 49669: 'Règul', 36850: 'Càstor' };
const of = new Map(CONSTELLATIONS.map(({ constel: c }) => [c!.abbr, c!.of]));

// HYG 4.1 (David Nash, CC BY-SA 4.0), filtrat per scripts/build-sky-stars.mjs.
// HIP (o HR negat), ascensió recta en hores, declinació en graus, magnitud, nom i constel·lació.
type StarRow = [number, number, number, number, string, string];
const catalogueCode = (num: number) => num > 0 ? 'HIP ' + num : 'HR ' + -num;
export const cameraStars: SkyTarget[] = (rows as StarRow[]).map(([num, ra, dec, mag, label, con]) => {
  if (profiles[num]) return bodyById(profiles[num])!;
  const code = catalogueCode(num);
  return {
    id: code, name: localNames[num] || label || code, kind: 'estel', color: '#e6ecff',
    sky: { ra, dec, mag, constellation: of.get(con) ?? con, eye: mag < 4 ? 'ull nu' : 'cel fosc' },
  };
});
const starsById = new Map(cameraStars.map(b => [b.id, b]));
export const cameraTarget = (id: string) => bodyById(id) ?? starsById.get(id);

const comets = CATALOG.filter(b => b.kind === 'cometa');
const planets = BODIES.filter(b => b.id !== 'earth' && (b.body === Body.Moon || b.kind === 'planeta'));
const deep = CATALOG.filter(b => b.kind === 'cel profund' && b.sky?.eye === 'ull nu' && b.id !== MILKY_WAY_ID);

const key = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f·\s]/g, '').toLowerCase();
type Entry = { target: SkyTarget; terms: string[] };
let index: Entry[] | undefined;

/** Inclou el nom original i el codi HIP fins i tot si Cosmos té una fitxa en català. */
export function searchSky(text: string): SkyTarget[] {
  const q = key(text);
  if (!q) return [];
  index ??= [
    ...[...comets, ...planets].map(b => ({ target: b, terms: [b.name, b.id, ...b.aliases].map(key) })),
    ...cameraStars.map((b, i) => {
      const [num, , , , name] = rows[i] as StarRow;
      return { target: b, terms: [b.name, catalogueCode(num), name, ...(bodyById(b.id)?.aliases ?? [])].map(key) };
    }),
  ];
  const matches = index.filter(row => row.terms.some(t => t.includes(q)));
  const rank = (row: Entry) => row.terms.includes(q) ? 0 : row.terms.some(t => t.startsWith(q)) ? 1 : 2;
  return matches.sort((a, b) => rank(a) - rank(b)).slice(0, 10).map(row => row.target);
}

/** Una sola rotació equatorial → horitzontal per a tot el camp estel·lar. */
export function skyObjects(date: Date, place: Place, minAlt = 0, maxStarMag = 4.5): SkyObject[] {
  const out: SkyObject[] = [];
  const add = (b: SkyTarget, kind: SkyObjectKind, pos: Horizontal | null, mag: number | null) => {
    if (!pos || pos.alt < minAlt) return;
    out.push({ id: b.id, name: b.name, color: b.color, kind, pos, mag, direction: enuFromHorizontal(pos) });
  };

  for (const b of BODIES) {
    if (b.id === 'earth' || b.kind === 'planeta nan') continue;
    const pos = horizontalOf(b, date, place);
    if (b.body === Body.Sun) add(b, 'sol', pos, -26.7);
    else add(b, b.body === Body.Moon ? 'lluna' : 'planeta', pos, Illumination(b.body, date).mag);
  }
  for (const b of comets) add(b, 'cometa', horizontalOf(b, date, place), null);

  const time = new AstroTime(date);
  const rot = Rotation_EQJ_HOR(time, observerOf(place));
  const addFixed = (b: SkyTarget, kind: 'estel' | 'cel profund') => {
    const { ra, dec, mag } = b.sky!;
    add(b, kind, toHorizontal(rot, time, ra, dec), mag);
  };
  for (const b of deep) addFixed(b, 'cel profund');
  for (const b of cameraStars) {
    if (b.sky!.mag <= maxStarMag) addFixed(b, 'estel');
  }
  const iss = issState(date, place);
  if (iss?.sunlit && iss.pos.alt > 0) add(bodyById(ISS_ID)!, 'iss', iss.pos, -2.5);
  return out.sort((a, b) => (a.mag ?? Infinity) - (b.mag ?? Infinity));
}
