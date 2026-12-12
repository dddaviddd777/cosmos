import { describe, expect, it } from 'vitest';
import { searchSky } from '../sky/skyObjects';
import { labelBox, nearestPoint, pickObject } from './skyLabels';

describe('identificació al visor', () => {
  const box = { x: 4, y: 45, w: 382, h: 585 };
  it('gira els noms a la vora dreta i evita col·lisions amb els altres noms', () => {
    const right = labelBox(375, 120, 8, 70, box, [])!;
    expect(right.x + right.w).toBeLessThan(375);
    const next = labelBox(374, 125, 8, 70, box, [right])!;
    expect(next.y).toBeGreaterThanOrEqual(right.y + right.h);
    expect(next.x + next.w).toBeLessThanOrEqual(box.x + box.w);
    expect(labelBox(4, 45, 10, 70, box, [box])).toBeUndefined();
  });

  it('permet tocar un estel sense etiqueta i el tria per proximitat', () => {
    const hits = [
      { id: 'a', x: 40, y: 45, label: { x: 54, y: 34, w: 60, h: 22 } },
      { id: 'b', x: 52, y: 43 },
    ];
    expect(pickObject(hits, 50, 42)?.id).toBe('b');
    expect(pickObject(hits, 100, 50)?.id).toBe('a');
    expect(pickObject(hits, 280, 40)).toBeUndefined();
    expect(nearestPoint(hits, 100, 50, 28)).toBeUndefined();
  });

  it('cerca estrelles, cometes i planetes sense exigir accents ni espais', () => {
    expect(searchSky('regul')[0].name).toBe('Règul');
    expect(searchSky('hip 33579')[0].name).toBe('Adhara');
    expect(searchSky('Sirius')[0].id).toBe('sirius');
    expect(searchSky('HIP32349')[0].name).toBe('Sírius');
    expect(searchSky('67P')[0].id).toBe('67p');
    expect(searchSky('jupiter')[0].id).toBe('jupiter');
  });
});
