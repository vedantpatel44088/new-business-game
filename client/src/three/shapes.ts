import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * The six player pieces. Index matches TOKEN_COLORS / TOKEN_NAMES in shared/board.ts:
 * Disc, Block, Gem, Peak, Hex, Star. Every geometry sits on y = 0.
 */
export function pieceGeometry(shape: number): { geo: THREE.BufferGeometry; flat: boolean; height: number } {
  switch (shape) {
    case 1: {
      const g = new RoundedBoxGeometry(0.4, 0.4, 0.4, 4, 0.08);
      g.translate(0, 0.2, 0);
      return { geo: g, flat: false, height: 0.4 };
    }
    case 2: {
      const g = new THREE.OctahedronGeometry(0.27, 0);
      g.scale(1, 1.2, 1);
      g.rotateY(Math.PI / 4);
      g.translate(0, 0.27 * 1.2, 0);
      return { geo: g, flat: true, height: 0.65 };
    }
    case 3: {
      const g = new THREE.ConeGeometry(0.3, 0.52, 4, 1);
      g.rotateY(Math.PI / 4);
      g.translate(0, 0.26, 0);
      return { geo: g, flat: true, height: 0.52 };
    }
    case 4: {
      const g = new THREE.CylinderGeometry(0.25, 0.25, 0.32, 6, 1);
      g.rotateY(Math.PI / 6);
      g.translate(0, 0.16, 0);
      return { geo: g, flat: true, height: 0.32 };
    }
    case 5: {
      const g = new THREE.ExtrudeGeometry(starShape(0.29, 0.14), {
        depth: 0.14,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.03,
        bevelSegments: 3,
        curveSegments: 4,
      });
      g.translate(0, 0, -0.07);
      g.translate(0, 0.29 * Math.cos(Math.PI / 5) + 0.03, 0);
      return { geo: g, flat: false, height: 0.56 };
    }
    default: {
      const pts = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.21, 0),
        new THREE.Vector2(0.25, 0.015),
        new THREE.Vector2(0.265, 0.05),
        new THREE.Vector2(0.265, 0.19),
        new THREE.Vector2(0.25, 0.225),
        new THREE.Vector2(0.21, 0.24),
        new THREE.Vector2(0, 0.24),
      ];
      return { geo: new THREE.LatheGeometry(pts, 36), flat: false, height: 0.24 };
    }
  }
}

function starShape(outer: number, inner: number): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function polygon(n: number, r: number, rot = 0): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < n; i++) {
    const a = rot + (i * 2 * Math.PI) / n;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

/** A flat badge in the piece's shape, lying on the table (used to mark who owns a square). */
export function markGeometry(shape: number, r = 0.15): THREE.BufferGeometry {
  let s: THREE.Shape;
  switch (shape) {
    case 1: s = polygon(4, r * 1.12, Math.PI / 4); break;
    case 2: s = polygon(4, r * 1.15, 0); break;
    case 3: s = polygon(3, r * 1.25, Math.PI / 2); break;
    case 4: s = polygon(6, r * 1.08, 0); break;
    case 5: s = starShape(r * 1.3, r * 0.62); break;
    default: s = new THREE.Shape().absarc(0, 0, r, 0, Math.PI * 2, false); break;
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: false, curveSegments: 20 });
  // Shape is drawn in XY; lay it flat with its "up" pointing away from the viewer.
  g.rotateX(-Math.PI / 2);
  return g;
}

/** White base that every piece stands on, so pieces stay readable on any square. */
export function baseGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.27, 0),
    new THREE.Vector2(0.295, 0.02),
    new THREE.Vector2(0.295, 0.045),
    new THREE.Vector2(0.27, 0.065),
    new THREE.Vector2(0, 0.065),
  ];
  return new THREE.LatheGeometry(pts, 36);
}

export const BASE_H = 0.065;

/** A small house: body and a pitched roof, as two geometries. */
export function houseGeometry(): { body: THREE.BufferGeometry; roof: THREE.BufferGeometry } {
  const body = new RoundedBoxGeometry(0.18, 0.13, 0.18, 2, 0.02);
  body.translate(0, 0.065, 0);
  const roof = new THREE.ConeGeometry(0.165, 0.12, 4, 1);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 0.13 + 0.06, 0);
  return { body, roof };
}

/** A hotel: a taller, wider block with a flat cap. `alongX` says which way the long side runs. */
export function hotelGeometry(): { body: THREE.BufferGeometry; roof: THREE.BufferGeometry } {
  const body = new RoundedBoxGeometry(0.54, 0.3, 0.2, 2, 0.03);
  body.translate(0, 0.15, 0);
  const roof = new RoundedBoxGeometry(0.6, 0.07, 0.25, 2, 0.03);
  roof.translate(0, 0.3 + 0.025, 0);
  return { body, roof };
}

const PIP_LAYOUT: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

/** Which way each die face points. Opposite faces add up to 7. */
export const DIE_NORMALS: Record<number, THREE.Vector3> = {
  1: new THREE.Vector3(0, 1, 0),
  6: new THREE.Vector3(0, -1, 0),
  2: new THREE.Vector3(0, 0, 1),
  5: new THREE.Vector3(0, 0, -1),
  3: new THREE.Vector3(1, 0, 0),
  4: new THREE.Vector3(-1, 0, 0),
};

export const DIE_SIZE = 0.62;

/** Pip positions and orientations for one die, as matrices for an instanced mesh. */
export function diePipMatrices(): THREE.Matrix4[] {
  const out: THREE.Matrix4[] = [];
  const zAxis = new THREE.Vector3(0, 0, 1);
  for (const [value, n] of Object.entries(DIE_NORMALS)) {
    const q = new THREE.Quaternion().setFromUnitVectors(zAxis, n);
    const u = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const v = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    for (const [a, b] of PIP_LAYOUT[+value]) {
      const pos = n.clone().multiplyScalar(DIE_SIZE / 2 + 0.002).addScaledVector(u, a * 0.165).addScaledVector(v, b * 0.165);
      out.push(new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1)));
    }
  }
  return out;
}
