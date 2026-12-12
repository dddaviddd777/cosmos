export interface Box { x: number; y: number; w: number; h: number }
export interface ObjectHit {
  id: string;
  x: number;
  y: number;
  label?: Box;
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Prova els quatre costats sense retallar el text ni tapar noms prioritaris. */
export function labelBox(x: number, y: number, gap: number, w: number, bounds: Box, taken: Box[]): Box | undefined {
  const h = 22;
  const cx = Math.max(bounds.x, Math.min(x - w / 2, bounds.x + bounds.w - w));
  const options = [
    { x: x + gap, y: y - h / 2, w, h },
    { x: x - gap - w, y: y - h / 2, w, h },
    { x: cx, y: y + gap, w, h },
    { x: cx, y: y - gap - h, w, h },
  ];
  return options.find(b =>
    b.x >= bounds.x && b.x + w <= bounds.x + bounds.w &&
    b.y >= bounds.y && b.y + h <= bounds.y + bounds.h &&
    !taken.some(t => overlaps(b, t)));
}

/** Identifica pel punt, encara que el nom d'un altre astre passi pel centre. */
export function nearestPoint(hits: ObjectHit[], x: number, y: number, radius: number): ObjectHit | undefined {
  let nearest: ObjectHit | undefined;
  let distance = radius ** 2;
  for (const hit of hits) {
    const d = (x - hit.x) ** 2 + (y - hit.y) ** 2;
    if (d < distance) {
      nearest = hit;
      distance = d;
    }
  }
  return nearest;
}

/** En un grup dens, tria el punt més proper al dit. Els noms es poden tocar també. */
export function pickObject(hits: ObjectHit[], x: number, y: number): ObjectHit | undefined {
  const nearest = nearestPoint(hits, x, y, 18);
  if (nearest && (nearest.x - x) ** 2 + (nearest.y - y) ** 2 <= 6 ** 2) return nearest;
  return hits.find(({ label: b }) => b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) ?? nearest;
}
