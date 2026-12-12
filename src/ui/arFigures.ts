/**
 * Dibuix de les figures de les constel·lacions sobre la imatge de la càmera (cercador).
 * Es pinta en un canvas a cada fotograma, sense passar per React.
 */
import { pointProjector, project, type Mat3, type Projection } from '../sky/orientation';
import type { SkyFigure } from '../sky/constelSky';
import type { BandQuad } from '../sky/milkyway';
import type { Horizontal } from '../sky/sky';
import type { SkyObject } from '../sky/skyObjects';
import { labelBox, type Box, type ObjectHit } from './skyLabels';

export interface ArParams {
  R: Mat3;
  screenAngle: number;
  focal: number;
  w: number;
  h: number;
  top: number;
  bottom: number;
  target?: { name: string; proj: Projection };
  /** Constel·lació a ressaltar */
  highlight?: string;
  /** Constel·lació que ja té l'etiqueta de l'objectiu: no se'n repeteix el nom */
  noLabel?: string;
}

/** Més enllà d'aquest angle respecte del centre de la càmera, la projecció es deforma massa */
const MAX_OFF = 75;

const ok = (p: Projection) => p.front && p.offAngle < MAX_OFF;

export function drawFigures(
  canvas: HTMLCanvasElement, figures: SkyFigure[], p: ArParams, band: BandQuad[] = [], track: Horizontal[] = [],
  objects: SkyObject[] = [], skipId?: string,
): ObjectHit[] {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const [cw, ch] = [Math.round(p.w * dpr), Math.round(p.h * dpr)];
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, p.w, p.h);
  ctx.lineCap = 'round';

  // La Via Làctia, difuminada, per sota de les figures
  if (band.length) {
    ctx.filter = 'blur(8px)';
    for (const q of band) {
      const pr = q.pts.map((h) => project(h, p.R, p.screenAngle, p.focal, p.w, p.h));
      if (!pr.every(ok)) continue;
      ctx.fillStyle = `rgba(201, 212, 255, ${q.alpha})`;
      ctx.beginPath();
      pr.forEach((q2, k) => (k ? ctx.lineTo(q2.x, q2.y) : ctx.moveTo(q2.x, q2.y)));
      ctx.closePath();
      ctx.fill();
    }
    ctx.filter = 'none';
  }

  // Recorregut de l'Estació Espacial: per on passarà
  if (track.length > 1) {
    const pr = track.map((h) => project(h, p.R, p.screenAngle, p.focal, p.w, p.h));
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = 'rgba(120, 230, 255, 0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 1; i < pr.length; i++) {
      if (!ok(pr[i - 1]) || !ok(pr[i]) || track[i].alt < 0) continue;
      ctx.moveTo(pr[i - 1].x, pr[i - 1].y);
      ctx.lineTo(pr[i].x, pr[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // La ressaltada, l'última: queda per sobre
  const captions: { x: number; y: number; name: string; hi: boolean }[] = [];
  const ordered = [...figures].sort((a, b) => Number(a.body.id === p.highlight) - Number(b.body.id === p.highlight));
  for (const f of ordered) {
    const hi = f.body.id === p.highlight;
    const proj = f.stars.map((s) => project(s, p.R, p.screenAngle, p.focal, p.w, p.h));
    if (!proj.some((q) => q.onScreen)) continue;

    ctx.strokeStyle = hi ? 'rgba(255, 201, 74, 0.95)' : 'rgba(170, 190, 255, 0.5)';
    ctx.lineWidth = hi ? 2.2 : 1.2;
    ctx.beginPath();
    for (const [i, j] of f.lines) {
      const [a, b] = [proj[i], proj[j]];
      // Sota l'horitzó no es dibuixa: hi ha terra
      if (!ok(a) || !ok(b) || (f.stars[i].alt < 0 && f.stars[j].alt < 0)) continue;
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();

    // Els punts es dibuixen amb el catàleg per respectar el filtre de brillantor
    // i garantir que cada marca visible es pugui tocar.
    const c = project(f.center, p.R, p.screenAngle, p.focal, p.w, p.h);
    if (c.onScreen && f.center.alt > 0 && f.body.id !== p.noLabel) {
      captions.push({ x: c.x, y: c.y, name: f.body.name, hi });
    }
  }

  return drawObjects(ctx, objects, p, captions, skipId);
}

/** Les marques i la selecció són independents de l'espai disponible per al nom. */
function drawObjects(
  ctx: CanvasRenderingContext2D, objects: SkyObject[], p: ArParams,
  captions: { x: number; y: number; name: string; hi: boolean }[], skipId?: string,
): ObjectHit[] {
  const projectPoint = pointProjector(p.R, p.screenAngle, p.focal, p.w, p.h);
  const hits: ObjectHit[] = [];
  const bounds = { x: 4, y: p.top, w: p.w - 8, h: p.h - p.top - p.bottom };
  const taken: Box[] = [];
  const labels: { hit: ObjectHit; gap: number; name: string; font: string; color: string }[] = [];
  const target = p.target;
  if (target?.proj.onScreen) {
    const { x, y } = target.proj;
    taken.push({ x: x - 22, y: y - 22, w: 44, h: 44 });
    labels.push({ hit: { x, y, id: '' }, gap: 25, name: target.name, font: '700 15px', color: '#ffc94a' });
  }
  for (const o of objects) {
    if (o.id === skipId) continue;
    const q = projectPoint(o.direction);
    if (!q || q.y < bounds.y || q.y > p.h - p.bottom) continue;
    const hit: ObjectHit = { id: o.id, ...q };
    const sun = o.kind === 'sol', moon = o.kind === 'lluna', comet = o.kind === 'cometa';
    const planet = o.kind === 'planeta', star = o.kind === 'estel';
    const mag = o.mag ?? 6;
    const near = (q.x - p.w / 2) ** 2 + (q.y - p.h / 2) ** 2 < 38 ** 2;
    const bright = !star || mag <= 3.5;
    const r = Math.max(1, Math.min(4.5, 3.9 - 0.47 * mag));
    const ring = sun || moon ? 23 : bright ? r + 5 : r;
    const color = sun ? '#ffb199' : comet ? '#79f5d2' : planet ? '#ffe2a8' : o.kind === 'iss' ? '#bff6ff' : '#e9eeff';
    if (!sun) hits.push(hit);

    if (bright) {
      ctx.lineWidth = planet || comet ? 2 : 1.3;
      ctx.strokeStyle = planet ? o.color : color;
      if (comet) ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(q.x, q.y, ring, 0, Math.PI * 2);
      ctx.stroke();
      if (comet) ctx.setLineDash([]);
      taken.push({ x: q.x - ring, y: q.y - ring, w: 2 * ring, h: 2 * ring });
    }
    if (!moon && !sun && !comet) {
      ctx.fillStyle = star && !bright ? 'rgba(217,229,255,0.73)' : color;
      ctx.beginPath();
      ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (bright || (near && mag < 5)) {
      const name = sun ? '⚠ No miris el Sol' : comet ? '☄ ' + o.name.replace('Cometa ', '').split('/')[0] : o.name;
      const font = !star || mag < 1.5 ? '700 14px' : '13px';
      labels.push({ hit, gap: ring + 2, name, font, color });
    }
  }

  // Primer l'objectiu, després els astres per brillantor i finalment les figures.
  for (const c of captions.reverse()) {
    labels.push({ hit: { ...c, id: '' }, gap: 2, name: c.name,
      font: c.hi ? '700 15px' : 'italic 13px', color: c.hi ? '#ffc94a' : '#b5c3eb' });
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,.92)';
  for (const { hit, gap, name, color, font } of labels) {
    ctx.font = font + ' system-ui, sans-serif';
    const w = Math.min(bounds.w, ctx.measureText(name).width + 8);
    const box = labelBox(hit.x, hit.y, gap, w, bounds, taken);
    if (!box) continue;
    hit.label = box;
    taken.push(box);
    ctx.strokeText(name, box.x + 4, box.y + 11, w - 8);
    ctx.fillStyle = color;
    ctx.fillText(name, box.x + 4, box.y + 11, w - 8);
  }
  return hits;
}
