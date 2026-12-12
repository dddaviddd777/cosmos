import { useMemo, useState } from 'react';
import type { SkyTarget } from '../astro/bodies';
import { cameraTarget, searchSky, type SkyObject } from '../sky/skyObjects';
import { cardinal, horizontalOf, type Place } from '../sky/sky';

interface Props {
  objects: SkyObject[];
  now: Date;
  place: Place;
  select: (target: SkyTarget) => void;
}

export function FinderSearch({ objects, now, place, select }: Props) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => query.trim()
    ? searchSky(query)
    : objects.filter(o => o.kind === 'lluna' || o.kind === 'planeta' || o.kind === 'estel')
      .slice(0, 6).map(o => cameraTarget(o.id)!), [objects, query]);
  const list = useMemo(() => results.map(b => ({ b, pos: horizontalOf(b, now, place) })), [results, now, place]);

  return (
    <div className="finder__search">
      <input type="search" autoFocus aria-label="Cerca un astre" placeholder="Nom, HIP o HR" value={query} onChange={e => setQuery(e.target.value)} />
      {!query.trim() && <p>Els més brillants sobre l’horitzó</p>}
      {!list.length && <p>Cap coincidència. Prova un altre nom o número.</p>}
      {list.map(({ b, pos }) => pos && (
        <button key={b.id} onClick={() => select(b)}>
          <strong>{b.name}</strong>
          <span>{pos.alt < 0 ? 'Sota l’horitzó' : cardinal(pos.az) + ' · ' + Math.round(pos.alt) + '°'}</span>
        </button>
      ))}
    </div>
  );
}
