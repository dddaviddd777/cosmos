import { useEffect, useMemo, useRef, useState } from 'react';
import { toBody, withArticle, type SkyTarget } from '../astro/bodies';
import { angleDiff } from '../sky/orientation';
import { PLACE_PRESETS, requestOrientationPermission, useLocation } from '../sky/hooks';
import { cardinal, towardsCardinal, horizontalOf, nextRise, skyTargetOf, visibilityOf } from '../sky/sky';
import { cameraTarget } from '../sky/skyObjects';
import { SkyMap } from './SkyMap';
import { FinderSearch } from './FinderSearch';
import { pickObject } from './skyLabels';
import { useStoredFlag } from './prefs';
import { useDialog } from './useDialog';
import { useSkyView, type Calibration } from './useSkyView';

interface Props {
  initialBody?: SkyTarget;
  onClose: () => void;
  night: boolean;
  onNight: (on: boolean) => void;
}

const CENTERED_DEG = 3;
const CALIB_KEY = 'cosmos.calibration';
const FOV_KEY = 'cosmos.camera.fov';
const MAG_KEY = 'cosmos.camera.mag';

function loadCalibration(): Calibration | null {
  try {
    const c = JSON.parse(sessionStorage.getItem(CALIB_KEY) ?? 'null');
    return c?.absolute && Number.isFinite(c.daz) && Number.isFinite(c.dalt) ? c : null;
  } catch {
    return null;
  }
}

function loadFov(): number {
  try {
    const f = Number(localStorage.getItem(FOV_KEY));
    if (f >= 40 && f <= 100) return f;
  } catch { /* sense emmagatzematge */ }
  return 65;
}

const fmtTime = (d: Date) => d.toLocaleTimeString('ca', { hour: '2-digit', minute: '2-digit' });
const fmtDeg = (v: number) => `${Math.round(v)}°`;

/** «avui», «demà» o «demà passat» segons el dia local */
function dayLabel(d: Date, now: Date): string {
  const days = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000,
  );
  return days <= 0 ? 'avui' : days === 1 ? 'demà' : 'demà passat';
}

export function SkyFinder({ initialBody, onClose, night, onNight }: Props) {
  const dialog = useDialog<HTMLDivElement>(onClose);
  const [body, setBody] = useState(initialBody);
  const target = body && skyTargetOf(body);
  const [panel, setPanel] = useState<'search' | 'layers' | 'align' | null>(null);
  const [showCst, setShowCst] = useStoredFlag('cosmos.skymap.constellations', true);
  const [showComets, setShowComets] = useStoredFlag('cosmos.camera.comets', true);
  const [maxMag, setMaxMag] = useState(() => {
    try {
      const m = Number(localStorage.getItem(MAG_KEY));
      if (m === 3 || m === 6.5) return m;
    } catch { /* sense emmagatzematge */ }
    return 4.5;
  });
  const [fov, setFov] = useState(loadFov);
  const [phase, setPhase] = useState<'intro' | 'running'>('intro');
  const [mode, setMode] = useState<'camera' | 'map'>('camera');
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [calib, setCalib] = useState<Calibration | null>(loadCalibration);
  const location = useLocation();
  const place = location.place;

  // Rellotge real (no el de la simulació): el cel d'ara mateix
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const vis = useMemo(() => (body && place ? visibilityOf(body, now, place) : null), [body, now, place]);
  const danger = vis?.danger ?? body?.id === 'sun';
  // Propera sortida (si ara és sota l'horitzó): es recalcula com a molt un cop per minut
  const minute = Math.floor(now.getTime() / 60_000);
  const below = !!vis && vis.pos.alt < 0;
  const rise = useMemo(() => {
    if (!place || !below || !target) return null;
    const time = nextRise(target, new Date(minute * 60_000), place);
    return time ? { time, az: horizontalOf(target, time, place)!.az } : null;
  }, [place, target, below, minute]);

  const cameraMode = phase === 'running' && mode === 'camera' && !danger && !!place;
  const { video, canvas, header, footer, view, sensors, camera, hits, objects } = useSkyView({
    active: cameraMode, now, place, target, pos: vis?.pos, showCst, showComets, maxMag, calib, fov,
  });
  const proj = view?.proj;
  const centered = !!proj && proj.offAngle < CENTERED_DEG && !below;
  const nearest = view?.nearest && cameraTarget(view.nearest);
  const wasCentered = useRef(false);
  useEffect(() => {
    if (centered && !wasCentered.current) navigator.vibrate?.(80);
    if (centered) wasCentered.current = true;
    else if (!proj || proj.offAngle > CENTERED_DEG * 2) wasCentered.current = false;
  }, [centered, proj]);

  useEffect(() => {
    if (sensors === 'none') {
      setMode('map');
      setNotice('No arriben dades dels sensors de moviment. Et mostrem el mapa del cel.');
    }
    // El nord relatiu només és vàlid mentre els sensors continuen actius.
    if (!cameraMode) {
      setPanel(null);
      setCalib(c => c?.absolute ? c : null);
    }
  }, [sensors, cameraMode]);

  function select(next?: SkyTarget) {
    setBody(next);
    setPanel(null);
    setNotice(null);
  }

  function saveCalib(c: Calibration | null) {
    setCalib(c);
    setPanel(null);
    try {
      if (c?.absolute) sessionStorage.setItem(CALIB_KEY, JSON.stringify(c));
      else sessionStorage.removeItem(CALIB_KEY);
    } catch { /* sense emmagatzematge */ }
  }

  function calibrate() {
    if (!view || !vis || below || danger) return;
    saveCalib({
      daz: angleDiff(view.raw.az, vis.pos.az), dalt: view.raw.alt - vis.pos.alt, absolute: view.absolute,
    });
  }

  function changeFov(value: number) {
    setFov(value);
    try { localStorage.setItem(FOV_KEY, String(value)); } catch { /* sense emmagatzematge */ }
  }

  const start = async (wantCamera: boolean) => {
    // A l'iPhone, el permís dels sensors s'ha de demanar dins d'aquest toc
    const sensorsOk = wantCamera && window.isSecureContext ? await requestOrientationPermission() : false;
    if (!place || (phase === 'intro' && place.name === 'La teva ubicació')) location.request();
    setNotice(null);
    if (wantCamera && !window.isSecureContext) setNotice('La càmera i la brúixola només funcionen en connexions segures (https).');
    else if (wantCamera && !sensorsOk) setNotice('Sense permís per als sensors de moviment: et mostrem el mapa del cel.');
    setMode(wantCamera && sensorsOk ? 'camera' : 'map');
    setPhase('running');
  };

  let guide = '';
  if (view?.aligned && vis && !below && proj) {
    const dAz = angleDiff(vis.pos.az, view.cam.az);
    const dAlt = vis.pos.alt - view.cam.alt;
    const parts: string[] = [];
    if (Math.abs(dAz) > CENTERED_DEG) parts.push((dAz > 0 ? 'Dreta ' : 'Esquerra ') + fmtDeg(Math.abs(dAz)));
    if (Math.abs(dAlt) > CENTERED_DEG) parts.push((dAlt > 0 ? 'Amunt ' : 'Avall ') + fmtDeg(Math.abs(dAlt)));
    guide = centered ? 'Al centre del visor' : parts.join(' · ') || fmtDeg(proj.offAngle) + ' del centre';
  }

  const arrowR = Math.min(window.innerWidth, window.innerHeight) * 0.26;
  const title = body ? withArticle(body) : 'Cel lliure';
  const unavailable = camera === 'denied' || camera === 'unavailable';
  const coords = vis?.pos ?? view?.cam;

  return (
    <div
      ref={dialog}
      className={`finder ${cameraMode ? 'finder--camera' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={body ? `Troba ${title} al cel` : 'Identifica el cel'}
      onClick={e => {
        if (!cameraMode || (e.target as HTMLElement).closest('button, a, select, input, section, header')) return;
        if (panel) { setPanel(null); return; }
        const box = e.currentTarget.getBoundingClientRect();
        const hit = pickObject(hits.current, e.clientX - box.left, e.clientY - box.top);
        if (hit) select(cameraTarget(hit.id));
      }}
    >
      {cameraMode && <video ref={video} className="finder__video" playsInline muted autoPlay />}

      <header ref={header} className="finder__top">
        <button onClick={onClose} aria-label="Tanca">✕</button>
        <div className="finder__title">
          <strong>{body?.name ?? title}</strong>
          {place && <small>{place.name ?? `${place.lat.toFixed(2)}, ${place.lon.toFixed(2)}`} · {fmtTime(now)}</small>}
        </div>
        {phase === 'running' && place && !danger && (
          <button onClick={() => start(mode !== 'camera')}>{mode === 'camera' ? 'Mapa' : 'Càmera'}</button>
        )}
        <button className={night ? 'active' : ''} aria-pressed={night} onClick={() => onNight(!night)} aria-label="Mode nocturn">🌙</button>
      </header>

      {phase === 'intro' && (
        <section className="finder__panel finder__intro">
          <h2>{!body ? 'Què veus al cel?' : danger ? `On és ${title} ara?` : `Troba ${title} al cel`}</h2>
          {danger ? (
            <p>Per seguretat, no et guiarem amb la càmera: et mostrarem on és en un mapa del cel. Només necessitem la teva ubicació.</p>
          ) : (
          <>
          <p>Apunta el mòbil al cel {target ? `i et guiarem fins ${toBody(target)}` : 'i toca un punt o un nom per identificar-lo'}.</p>
          <ul>
            <li>📍 <strong>La ubicació</strong> determina quin tros de cel veus.</li>
            <li>📷 <strong>La càmera</strong> mostra el cel a la pantalla.</li>
            <li>🧭 <strong>Els sensors</strong> indiquen cap on apuntes.</li>
          </ul>
          </>
          )}
          <p className="muted">Les marques es calculen amb l’hora, la ubicació i l’orientació. La imatge de la càmera es queda al mòbil.</p>
          {place && <button className="finder__locate" onClick={location.request}>{location.status === 'asking' ? 'Actualitzant…' : 'Actualitza la ubicació'}</button>}
          {location.status === 'denied' && place && <p>Sense permís per actualitzar la ubicació.</p>}
          {location.status === 'unavailable' && place && <p>No s’ha pogut actualitzar la ubicació.</p>}
          {danger && <p className="finder__danger">{vis?.notes[0] ?? '⚠️ No miris mai el Sol directament.'}</p>}
          <div className="finder__buttons">
            {!danger && <button className="primary" onClick={() => start(true)}>Comença amb la càmera</button>}
            <button onClick={() => start(false)}>Mostra’m el mapa del cel</button>
          </div>
          {!danger && <p className="muted finder__tip">Consell: allunya’t d’objectes metàl·lics i, si la brúixola falla, mou el mòbil fent la forma d’un 8.</p>}
        </section>
      )}

      {phase === 'running' && !place && (
        <section className="finder__panel">
          <h2>On ets?</h2>
          {location.status === 'asking' && <p>Esperant la ubicació…</p>}
          {location.status === 'denied' && <p>No tenim permís per a la ubicació. Tria la ciutat més propera:</p>}
          {location.status === 'unavailable' && <p>No s’ha pogut obtenir la ubicació. Tria la ciutat més propera:</p>}
          <div className="finder__buttons">
            <button onClick={location.request}>📍 Utilitza la meva ubicació</button>
            <select defaultValue="" onChange={(e) => e.target.value && location.setPlace(PLACE_PRESETS[Number(e.target.value)])} aria-label="Tria una ciutat">
              <option value="" disabled>Tria una ciutat…</option>
              {PLACE_PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
            </select>
          </div>
        </section>
      )}

      {phase === 'running' && place && (
        <>
          {cameraMode && (
            <div className="finder__overlay" aria-hidden="true">
              <canvas ref={canvas} className="finder__figures" />
              <div className={`finder__cross ${centered ? 'finder__cross--hit' : ''}`} />
              {proj && !below && (proj.onScreen ? (
                <div className="finder__target" style={{ left: proj.x, top: proj.y }} />
              ) : (
                <div
                  className="finder__arrow"
                  style={{ transform: `translate(-50%, -50%) rotate(${proj.arrowDeg}deg) translateX(${arrowR}px)` }}
                >➜</div>
              ))}
            </div>
          )}
          {cameraMode && sensors === 'waiting' && <div className="finder__center-msg">Esperant els sensors…</div>}
          {cameraMode && unavailable && <div className="finder__center-msg">Sense vídeo de la càmera posterior. El visor continua amb els sensors.</div>}

          {!cameraMode && (
            <section className="finder__panel finder__map">
              <SkyMap target={target} place={place} now={now} />
              <p className="muted finder__map-help">El centre del mapa és just damunt del teu cap i la vora és l’horitzó. Aguanta’l per sobre del cap amb la «N» apuntant cap al nord.</p>
            </section>
          )}

          <section className="finder__bottom" ref={footer}>
            {notice && <p className="finder__notice">{notice}</p>}
            {place.name === 'La teva ubicació' && (location.status === 'denied' || location.status === 'unavailable') && (
              <p className="finder__notice">Fem servir l’última ubicació desada. <button className="finder__locate" onClick={location.request}>Actualitza-la</button></p>
            )}
            {body && !vis && <p>No tenim la posició actual d’aquest objecte.</p>}
            {cameraMode && view && !view.aligned && (
              <p className="finder__notice">Sense nord de referència. {target && !below ? 'Centra l’astre que coneixes i prem «Calibra».' : 'Prem «Cerca» i tria un astre que reconeguis per calibrar el visor.'}</p>
            )}
            {cameraMode && !body && view?.aligned && (
              nearest ? <button className="finder__nearest" onClick={() => select(nearest)}>A prop del centre · <strong>{nearest.name}</strong> ›</button>
                : <p className="finder__hint">Toca un punt o un nom per identificar-lo</p>
            )}
            {cameraMode && guide && <p className={`finder__guide ${centered ? 'finder__guide--hit' : ''}`}>{guide}</p>}
            {!cameraMode && vis && !below && !danger && (
              <p className="finder__guide">Mira {towardsCardinal(vis.pos.az)} i aixeca la vista {fmtDeg(vis.pos.alt)} sobre l’horitzó.</p>
            )}
            {vis?.notes.map(n => (
              <p key={n} className={n.startsWith('⚠️') ? 'finder__danger' : 'finder__note'}>{n}</p>
            ))}
            {rise && (
              <p>Sortirà {dayLabel(rise.time, now)} a les <strong>{fmtTime(rise.time)}</strong>, per l’horitzó {cardinal(rise.az)} ({fmtDeg(rise.az)}).</p>
            )}
            {coords && (vis || view?.aligned) && (
              <p className="muted finder__coords">
                {cardinal(coords.az)} · Azimut {fmtDeg(coords.az)} · Altura {fmtDeg(coords.alt)}
                {vis?.magnitude !== undefined && ` · Mag. ${vis.magnitude.toLocaleString('ca', { maximumFractionDigits: 2 })}`}
              </p>
            )}
            {cameraMode && (
              <div className="finder__buttons finder__tools">
                <button aria-expanded={panel === 'search'} onClick={() => setPanel(panel === 'search' ? null : 'search')}>Cerca</button>
                <button aria-expanded={panel === 'layers'} onClick={() => setPanel(panel === 'layers' ? null : 'layers')}>Capes</button>
                <button aria-expanded={panel === 'align'} onClick={() => setPanel(panel === 'align' ? null : 'align')}>Calibra</button>
                {body && <button onClick={() => select()}>Cel lliure</button>}
              </div>
            )}
            {!cameraMode && body && <div className="finder__buttons"><button onClick={() => select()}>Cel lliure</button></div>}
          </section>

          {cameraMode && panel && (
            <section className={`finder__drawer finder__drawer--${panel}`}>
              <div className="finder__drawer-title">
                <strong>{panel === 'layers' ? 'Capes del cel' : panel === 'align' ? 'Alinea les marques' : 'Cerca un astre'}</strong>
                <button onClick={() => setPanel(null)} aria-label="Tanca el panell">✕</button>
              </div>
              {panel === 'search' && <FinderSearch objects={objects} now={now} place={place} select={select} />}
              {panel === 'layers' && (
                <>
                  <label>Estrelles
                    <select aria-label="Estrelles" value={maxMag} onChange={e => {
                      setMaxMag(Number(e.target.value));
                      try { localStorage.setItem(MAG_KEY, e.target.value); } catch { /* sense emmagatzematge */ }
                    }}>
                      <option value="3">Més brillants · mag. 3</option>
                      <option value="4.5">Habituals · mag. 4,5</option>
                      <option value="6.5">Totes · mag. 6,5</option>
                    </select>
                  </label>
                  <label>Constel·lacions i Via Làctia <input type="checkbox" checked={showCst} onChange={e => setShowCst(e.target.checked)} /></label>
                  <label>Cometes <input type="checkbox" checked={showComets} onChange={e => setShowComets(e.target.checked)} /></label>
                  <p>Els cercles discontinus indiquen la posició prevista dels cometes. Poden ser massa febles per veure’ls.</p>
                </>
              )}
              {panel === 'align' && (
                <>
                  {target && vis && !below && view ? (
                    <>
                      <p>Centra {withArticle(target)} al cercle. Quan hi coincideixi, fixa la posició.</p>
                      <button className="primary" onClick={calibrate}>Ja el tinc al centre</button>
                    </>
                  ) : (
                    <button className="primary" onClick={() => setPanel('search')}>Tria un astre conegut</button>
                  )}
                  <label>Camp de visió · {fov}°
                    <input type="range" min="40" max="100" step="1" value={fov} onChange={e => changeFov(Number(e.target.value))} />
                  </label>
                  <p>Si el centre coincideix però les marques dels costats queden massa separades, augmenta l’angle. Si queden massa juntes, redueix-lo.</p>
                  {(calib || fov !== 65) && <button onClick={() => { changeFov(65); saveCalib(null); }}>Restableix el calibratge</button>}
                </>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
