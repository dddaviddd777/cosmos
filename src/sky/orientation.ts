/**
 * Matemàtica de l'orientació del mòbil (especificació W3C DeviceOrientation).
 *
 * Marc de la Terra (ENU): x = est, y = nord, z = amunt.
 * Marc del dispositiu: x = dreta de la pantalla, y = part de dalt, z = surt de la pantalla cap a tu.
 * La càmera posterior mira cap a −z.
 * R = Rz(α) · Rx(β) · Ry(γ) passa del marc del dispositiu al de la Terra.
 */
import type { Horizontal } from './sky';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
/** Matriu 3×3 per files */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

const D = Math.PI / 180;

export function rotationFromEuler(alpha: number, beta: number, gamma: number): Mat3 {
  const [ca, sa] = [Math.cos(alpha * D), Math.sin(alpha * D)];
  const [cb, sb] = [Math.cos(beta * D), Math.sin(beta * D)];
  const [cg, sg] = [Math.cos(gamma * D), Math.sin(gamma * D)];
  return [
    ca * cg - sa * sb * sg, -sa * cb, ca * sg + sa * sb * cg,
    sa * cg + ca * sb * sg, ca * cb, sa * sg - ca * sb * cg,
    -cb * sg, sb, cb * cg,
  ];
}

const mul = (m: Mat3, v: Vec3): Vec3 => ({
  x: m[0] * v.x + m[1] * v.y + m[2] * v.z,
  y: m[3] * v.x + m[4] * v.y + m[5] * v.z,
  z: m[6] * v.x + m[7] * v.y + m[8] * v.z,
});
/** Multiplica per la transposada (= inversa, perquè R és una rotació) */
const mulT = (m: Mat3, v: Vec3): Vec3 => ({
  x: m[0] * v.x + m[3] * v.y + m[6] * v.z,
  y: m[1] * v.x + m[4] * v.y + m[7] * v.z,
  z: m[2] * v.x + m[5] * v.y + m[8] * v.z,
});

export function enuFromHorizontal(h: Horizontal): Vec3 {
  const [ca, sa] = [Math.cos(h.alt * D), Math.sin(h.alt * D)];
  return { x: ca * Math.sin(h.az * D), y: ca * Math.cos(h.az * D), z: sa };
}

export function horizontalFromEnu(v: Vec3): Horizontal {
  const r = Math.hypot(v.x, v.y, v.z) || 1;
  const az = (Math.atan2(v.x, v.y) / D + 360) % 360;
  return { az, alt: Math.asin(Math.max(-1, Math.min(1, v.z / r))) / D };
}

/** Cap on apunta la càmera posterior. */
export function cameraDirection(R: Mat3): Horizontal {
  return horizontalFromEnu(mul(R, { x: 0, y: 0, z: -1 }));
}

/** Corregeix els eixos de la càmera sencera, conservant els angles entre estels.
 * Primer es gira cap al nord, es corregeix l'altura i es recupera el rumb corregit.
 */
export function alignCamera(R: Mat3, daz: number, dalt: number): Mat3 {
  if (!daz && !dalt) return R;
  const az = cameraDirection(R).az;
  const toNorth = rotationFromEuler(az, 0, 0);
  const fromNorth = rotationFromEuler(daz - az, -dalt, 0);
  const result = [...R] as Mat3;
  for (let i = 0; i < 3; i++) {
    const v = mul(fromNorth, mul(toNorth, { x: R[i], y: R[i + 3], z: R[i + 6] }));
    result[i] = v.x;
    result[i + 3] = v.y;
    result[i + 6] = v.z;
  }
  return result;
}

/** Projector per a milers de punts. Calcula el gir de pantalla una sola vegada
 * i descarta els punts exteriors abans de fer la divisió en perspectiva. */
export function pointProjector(R: Mat3, angle: number, focal: number, w: number, h: number) {
  const c = Math.cos(angle * D), s = Math.sin(angle * D);
  return (v: Vec3) => {
    const d = mulT(R, v);
    if (d.z >= -1e-6) return null;
    const dx = focal * (d.x * c - d.y * s);
    const dy = focal * (d.x * s + d.y * c);
    if (Math.abs(dx) > -d.z * w / 2 || Math.abs(dy) > -d.z * h / 2) return null;
    return { x: w / 2 + dx / -d.z, y: h / 2 - dy / -d.z };
  };
}

export interface Projection {
  /** L'objectiu és dins del camp de visió de la pantalla */
  onScreen: boolean;
  /** És davant de la càmera (x i y tenen sentit encara que caigui fora de la pantalla) */
  front: boolean;
  /** Posició a la pantalla (px des de dalt a l'esquerra), vàlida si onScreen */
  x: number;
  y: number;
  /** Angle entre el centre de la càmera i l'objectiu (graus) */
  offAngle: number;
  /** Direcció cap a on girar, en graus CSS (0 = dreta, 90 = avall) */
  arrowDeg: number;
}

/**
 * Projecta una direcció del cel a la pantalla.
 * @param screenAngle  screen.orientation.angle (0 vertical, 90 / 270 horitzontal)
 * @param focalPx      distància focal de la vista en píxels CSS
 */
export function project(target: Horizontal, R: Mat3, screenAngle: number, focalPx: number, w: number, h: number): Projection {
  const d = mulT(R, enuFromHorizontal(target));
  // Dels eixos del dispositiu als de la pantalla segons la rotació de la pantalla
  const t = screenAngle * D;
  const sx = d.x * Math.cos(t) - d.y * Math.sin(t);
  const sy = d.x * Math.sin(t) + d.y * Math.cos(t);
  const offAngle = Math.acos(Math.max(-1, Math.min(1, -d.z))) / D;
  const arrowDeg = Math.atan2(-sy, sx) / D; // y de pantalla cap avall
  if (d.z >= -1e-6) return { onScreen: false, front: false, x: 0, y: 0, offAngle, arrowDeg };
  const x = w / 2 + (focalPx * sx) / -d.z;
  const y = h / 2 - (focalPx * sy) / -d.z;
  const onScreen = x >= 0 && x <= w && y >= 0 && y <= h;
  return { onScreen, front: true, x, y, offAngle, arrowDeg };
}

/**
 * Distància focal (px CSS) d'un vídeo de càmera mostrat amb object-fit: cover.
 * @param fovLongDeg camp de visió de la càmera en el seu costat llarg (típic en mòbils: 60–70°)
 */
export function focalForCover(videoW: number, videoH: number, viewW: number, viewH: number, fovLongDeg: number): number {
  const scale = Math.max(viewW / videoW, viewH / videoH);
  const focalVideo = Math.max(videoW, videoH) / 2 / Math.tan((fovLongDeg / 2) * D);
  return focalVideo * scale;
}

/** Diferència d'angles en [−180, 180) */
export const angleDiff = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;
