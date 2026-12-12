import { useEffect, useMemo, useRef, useState } from 'react';
import type { SkyTarget } from '../astro/bodies';
import { constellationByOf } from '../astro/constellations';
import { constellationsInSky } from '../sky/constelSky';
import { screenAngle, useCamera, useOrientation } from '../sky/hooks';
import { ISS_ID, nextIssSighting, passTrack } from '../sky/iss';
import { bandQuads, milkyWayInSky } from '../sky/milkyway';
import {
  alignCamera, cameraDirection, focalForCover, project, rotationFromEuler, type Mat3, type Projection,
} from '../sky/orientation';
import type { Horizontal, Place } from '../sky/sky';
import { skyObjects } from '../sky/skyObjects';
import { drawFigures } from './arFigures';
import { nearestPoint, type ObjectHit } from './skyLabels';

export interface Calibration {
  daz: number;
  dalt: number;
  absolute: boolean;
}

interface Options {
  target?: SkyTarget;
  pos?: Horizontal;
  place: Place | null;
  active: boolean;
  now: Date;
  calib: Calibration | null;
  showCst: boolean;
  showComets: boolean;
  maxMag: number;
  fov: number;
}

interface View {
  raw: Horizontal;
  cam: Horizontal;
  absolute: boolean;
  aligned: boolean;
  proj?: Projection;
  nearest?: string;
}

/** Suavitza la matriu de rotació (filtre exponencial + reortonormalització) per evitar tremolors. */
function smoothInto(prev: Mat3 | null, next: Mat3, k = 0.25): Mat3 {
  // No interpolis entre lectures oposades en canviar de font d'orientació.
  if (!prev || prev[2] * next[2] + prev[5] * next[5] + prev[8] * next[8] < 0) return next;
  const m = prev.map((v, i) => v + (next[i] - v) * k) as Mat3;
  // Gram-Schmidt sobre les columnes
  const c0 = [m[0], m[3], m[6]];
  const n0 = Math.hypot(...c0);
  const a = c0.map((v) => v / n0);
  const c1 = [m[1], m[4], m[7]];
  const d = a[0] * c1[0] + a[1] * c1[1] + a[2] * c1[2];
  const b0 = c1.map((v, i) => v - d * a[i]);
  const n1 = Math.hypot(...b0);
  const b = b0.map((v) => v / n1);
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
}

/** La capa astronòmica es calcula a baixa freqüència. En moure el mòbil
 * només cal projectar els vectors del cel local sobre el vídeo. */
export function useSkyView({ target, pos, place, active, now, calib, showCst, showComets, maxMag, fov }: Options) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const header = useRef<HTMLElement>(null);
  const footer = useRef<HTMLElement>(null);
  const camera = useCamera(active, video);
  const orientation = useOrientation(active);
  const hits = useRef<ObjectHit[]>([]);
  const [view, setView] = useState<View | null>(null);
  const minute = Math.floor(now.getTime() / 60_000);
  const tick = Math.floor(now.getTime() / 2000);
  const figures = useMemo(() => active && showCst && place
    ? constellationsInSky(new Date(minute * 60_000), place) : [], [active, showCst, place, minute]);
  const band = useMemo(() => active && showCst && place
    ? bandQuads(milkyWayInSky(new Date(minute * 60_000), place)) : [], [active, showCst, place, minute]);
  const objects = useMemo(() => active && place
    ? skyObjects(new Date(tick * 2000), place, 0, maxMag).filter(o => showComets || o.kind !== 'cometa')
    : [], [active, place, tick, showComets, maxMag]);
  const track = useMemo(() => {
    if (!active || target?.id !== ISS_ID || !place) return [];
    const d = new Date(minute * 60_000);
    const p = nextIssSighting(place, d);
    return p ? passTrack(p, place, d).points : [];
  }, [active, target?.id, place, minute]);
  const highlight = target?.constel ? target.id : target?.sky ? constellationByOf(target.sky.constellation)?.id : undefined;

  const frame = { figures, band, objects, track, highlight, pos, target, calib, fov };
  const latest = useRef(frame);
  latest.current = frame;
  useEffect(() => {
    if (!active || orientation.status !== 'on') {
      hits.current = [];
      setView(null);
      return;
    }
    let raf = 0;
    let prev: Mat3 | null = null;
    let absolute: boolean | undefined;
    let last = -Infinity;
    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop);
      const r = orientation.reading.current;
      const el = canvas.current;
      if (!r || !el || ms - last < 30) return;
      last = ms;
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h) return;
      const a = latest.current;
      if (absolute !== r.absolute) prev = null;
      absolute = r.absolute;
      prev = smoothInto(prev, rotationFromEuler(r.alpha, r.beta, r.gamma), 0.45);
      const raw = cameraDirection(prev);
      const cal = a.calib?.absolute === absolute ? a.calib : null;
      const aligned = absolute || !!cal;
      const R = cal ? alignCamera(prev, cal.daz, cal.dalt) : prev;
      const focal = focalForCover(camera.size?.w ?? w, camera.size?.h ?? h, w, h, a.fov);
      const sa = screenAngle();
      const proj = aligned && a.pos && a.pos.alt >= 0 ? project(a.pos, R, sa, focal, w, h) : undefined;
      const top = header.current?.offsetHeight ?? 0;
      const bottom = footer.current?.offsetHeight ?? 0;
      if (proj && (proj.y < top || proj.y > h - bottom)) proj.onScreen = false;
      hits.current = drawFigures(el, aligned ? a.figures : [], {
        R, screenAngle: sa, focal, w, h, top, bottom, highlight: a.highlight,
        noLabel: a.target?.constel ? a.target.id : undefined,
        target: proj && a.target ? { proj, name: a.target.name } : undefined,
      }, aligned ? a.band : [], aligned ? a.track : [], aligned ? a.objects : [], a.target?.id);
      const nearest = !a.target ? nearestPoint(hits.current, w / 2, h / 2, 28)?.id : undefined;
      setView({ cam: cameraDirection(R), raw, proj, absolute, aligned, nearest });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active, orientation.status, orientation.reading, camera.size]);

  return { video, canvas, header, footer, view, hits, sensors: orientation.status, camera: camera.status, objects };
}
