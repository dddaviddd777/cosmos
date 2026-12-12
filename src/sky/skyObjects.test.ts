import { describe, expect, it } from 'vitest';
import { bodyById, CATALOG } from '../astro/bodies';
import { horizontalOf, separation, visibilityOf } from './sky';
import { cameraStars, cameraTarget, skyObjects } from './skyObjects';

const bcn = { lat: 41.39, lon: 2.17, name: 'Barcelona' };

describe('objectes brillants per a la càmera', () => {
  const t = new Date('2026-11-19T20:27:00Z');
  const list = skyObjects(t, bcn);

  it('hi ha la Lluna i, al seu costat, Saturn', () => {
    const moon = list.find((o) => o.id === 'moon')!;
    const saturn = list.find((o) => o.id === 'saturn')!;
    expect(moon.kind).toBe('lluna');
    expect(saturn.kind).toBe('planeta');
    expect(Math.abs(moon.pos.az - saturn.pos.az)).toBeLessThan(40);
  });

  it('van del més brillant al més feble, sense la Terra ni la Via Làctia', () => {
    for (let i = 1; i < list.length; i++) expect(list[i].mag ?? Infinity).toBeGreaterThanOrEqual(list[i - 1].mag ?? Infinity);
    expect(list.some((o) => o.id === 'earth' || o.id === 'milky-way')).toBe(false);
    // També es poden triar els estels sense fitxa
    expect(list.some((o) => o.id === 'vega')).toBe(true);
    expect(list.some((o) => o.name === 'Markab' && cameraTarget(o.id)?.name === 'Markab')).toBe(true);
    for (const o of list) expect(o.pos.alt).toBeGreaterThanOrEqual(0);
  });
});

describe('camp estel·lar de tots dos hemisferis', () => {
  const t = new Date('2026-11-07T22:00:00Z');

  it('conserva totes les fitxes, sense duplicats ni identificadors buits', () => {
    expect(cameraStars.length).toBe(8849);
    expect(new Set(cameraStars.map(b => b.id)).size).toBe(cameraStars.length);
    expect(cameraStars.every(b => b.name && b.sky && b.sky.mag <= 6.5 && cameraTarget(b.id) === b)).toBe(true);
    for (const b of CATALOG.filter(b => b.kind === 'estel')) expect(cameraStars).toContain(b);
    expect(cameraStars.filter(b => b.name === 'Sírius')).toEqual([bodyById('sirius')]);
    expect(cameraStars.filter(b => b.sky!.mag <= 4.5)).toHaveLength(919);
  });

  it('inclou les set estrelles del Carro i les més brillants del sud', () => {
    const north = skyObjects(t, { lat: 65, lon: 4 });
    const south = skyObjects(t, { lat: -75, lon: 30 });
    for (const name of ['Dubhe', 'Merak', 'Phecda', 'Megrez', 'Alioth', 'Mizar', 'Alkaid']) {
      expect(north.some(o => o.name === name), name).toBe(true);
    }
    for (const name of ['Achernar', 'Hadar', 'Acrux', 'Alfa Centauri']) {
      expect(south.some(o => o.name === name), name).toBe(true);
      expect(north.some(o => o.name === name)).toBe(false);
    }
  });

  it('manté les posicions en canviar la densitat i en seleccionar qualsevol punt', () => {
    const full = skyObjects(t, bcn, 0, 6.5);
    expect(full.length).toBeGreaterThan(3500);
    const bright = skyObjects(t, bcn, 0, 3);
    const ids = new Set(full.map(o => o.id));
    expect(bright.every(o => ids.has(o.id) && (o.kind !== 'estel' || o.mag! <= 3))).toBe(true);
    for (const o of full.filter((_, i) => i % 53 === 0)) {
      expect(separation(o.pos, horizontalOf(cameraTarget(o.id)!, t, bcn)!)).toBeLessThan(0.001);
    }
  });

  it('mostra els set planetes i els sis cometes quan són sobre l’horitzó', () => {
    const all = skyObjects(t, bcn, -90);
    expect(all.filter(o => o.kind === 'planeta')).toHaveLength(7);
    expect(all.filter(o => o.kind === 'cometa')).toHaveLength(6);
    expect(all.filter(o => o.kind === 'cometa').every(o => o.mag === null)).toBe(true);
    const visible = skyObjects(t, bcn);
    const encke = visible.find(o => o.id === 'encke')!;
    expect(encke.pos.az).toBeCloseTo(230.443236, 1);
    expect(encke.pos.alt).toBeCloseTo(51.910366, 1);
    expect(visible.some(o => o.id === 'halley')).toBe(false);
    expect(visibilityOf(cameraTarget(encke.id)!, t, bcn)?.notes.join(' ')).toContain('incerta');
  });
});
