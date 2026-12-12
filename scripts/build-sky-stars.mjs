/**
 * HYG 4.1 (David Nash, Astronexus), CC BY-SA 4.0. El subconjunt resultant
 * manté la mateixa llicència. Vegeu el README per a les fonts i els canvis.
 * node scripts/build-sky-stars.mjs /ruta/hygdata_v41.csv
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const csv = readFileSync(process.argv[2], 'utf8');
if (createHash('sha256').update(csv).digest('hex') !== 'd9f69fd86bbf90a4e4d52b4c5c53eacfa6dfc0bfdef85bfd94f095e0bebe4ebd') {
  throw Error('Cal el fitxer original hygdata_v41.csv');
}
const greek = 'Alp Bet Gam Del Eps Zet Eta The Iot Kap Lam Mu Nu Xi Omi Pi Rho Sig Tau Ups Phi Chi Psi Ome'.split(' ');
const bayerName = (code) => {
  const [key, index] = code.split('-');
  const letter = 'αβγδεζηθικλμνξοπρστυφχψω'[greek.indexOf(key)];
  if (!letter) throw Error(code);
  return letter + (index ? '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(index)] : '');
};
const stars = [];
// Aquesta versió concreta no té comes dins els camps que ens interessen.
for (const line of csv.trimEnd().split(/\r?\n/).slice(1)) {
  const row = line.replaceAll('"', '').split(',');
  const [id, hip, , hr, , , proper, ra, dec, , , , , mag] = row;
  if (id === '0' || !mag || +mag > 6.5) continue; // El Sol es calcula per separat.
  const [bayer, flam, con] = row.slice(27, 30);
  const code = bayer ? bayerName(bayer) : flam;
  const name = proper || (code ? code + ' ' + con : '');
  stars.push({ hip, hr, ra: +ra, dec: +dec, mag: +mag, name, con });
}

// Si dos components queden a menys d'un minut d'arc, conserva el més brillant.
// Ordenar per declinació limita les comparacions a una franja molt estreta.
const D = Math.PI / 180;
const unique = [];
for (const s of stars.sort((a, b) => a.dec - b.dec)) {
  for (let i = unique.length - 1; i >= 0; --i) {
    const t = unique[i];
    if (s.dec - t.dec >= 1 / 60) break;
    const a = Math.sin((s.dec - t.dec) * D / 2) ** 2 +
      Math.cos(s.dec * D) * Math.cos(t.dec * D) * Math.sin((s.ra - t.ra) * 15 * D / 2) ** 2;
    if (a < Math.sin(D / 120) ** 2) {
      if (s.mag >= t.mag) s.skip = true;
      else t.skip = true;
    }
  }
  unique.push(s);
}
const rows = unique.filter(s => !s.skip).sort((a, b) => a.mag - b.mag)
  .map(({ hip, hr, ra, dec, mag, name, con }) => {
    if (!hip && !hr) throw Error('Falta un identificador: ' + ra);
    return JSON.stringify([hip ? +hip : -hr, +ra.toFixed(5), +dec.toFixed(4), mag, name, con]);
  });
writeFileSync(new URL('../src/data/sky-stars.json', import.meta.url), '[\n' + rows.join(',\n') + '\n]\n');
console.log(rows.length, 'estels');
