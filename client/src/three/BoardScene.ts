import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BOARD, BOARD_SIZE, GROUP_COLORS, tokenShape } from '../../../shared/board';
import type { GameState } from '../../../shared/engine';
import logoUrl from '../assets/logo-board.svg';
import { C, FONT_BODY, FONT_DISPLAY } from '../theme';
import { drawDeck, drawLabel, drawRing } from './labels';
import { bandBox, medalSpot, pieceSlot, ribbonBox, tileBox, type TileBox } from './layout';
import { BASE_H, DIE_NORMALS, DIE_SIZE, baseGeometry, diePipMatrices, hotelGeometry, houseGeometry, markGeometry, pieceGeometry } from './shapes';

export type Sfx = 'dice' | 'hop' | 'land' | 'card' | 'build';
export type View = 'angle' | 'top';

export interface SceneOptions {
  /** A square was tapped or clicked. */
  onSelect?: (square: number) => void;
  onSfx?: (s: Sfx) => void;
  /** The graphics context was lost and the scene can no longer draw. */
  onLost?: () => void;
  /** Decorative mode for the home screen: no input, a slow sway. */
  demo?: boolean;
}

const TILE_H = 0.16;
const GAP = 0.07;
const TRAY_TOP = 0.04;
const ANGLE_POLAR = 0.66;
const TOP_POLAR = 0.06;
const TARGET = new THREE.Vector3(0, 0, 0.25);

const clay = (color: string, flat = false, roughness = 0.84) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, flatShading: flat });

/** A slab with rounded corners (seen from above) and a softened top and bottom edge. Spans y 0..h. */
function slab(w: number, d: number, h: number, r: number, bevel = 0): THREE.BufferGeometry {
  const W = w - 2 * bevel;
  const D = d - 2 * bevel;
  const rr = Math.max(0.001, Math.min(r - bevel, W / 2, D / 2));
  const x = -W / 2;
  const y = -D / 2;
  const s = new THREE.Shape();
  s.moveTo(x + rr, y);
  s.lineTo(x + W - rr, y);
  s.quadraticCurveTo(x + W, y, x + W, y + rr);
  s.lineTo(x + W, y + D - rr);
  s.quadraticCurveTo(x + W, y + D, x + W - rr, y + D);
  s.lineTo(x + rr, y + D);
  s.quadraticCurveTo(x, y + D, x, y + D - rr);
  s.lineTo(x, y + rr);
  s.quadraticCurveTo(x, y, x + rr, y);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: h - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
  g.translate(0, 0, bevel);
  g.rotateX(-Math.PI / 2);
  return g;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const backOut = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

interface Tween {
  start: number;
  dur: number;
  fn: (k: number) => void;
  done: () => void;
}

interface Tile {
  box: TileBox;
  body: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  label: THREE.Mesh;
  bandMat?: THREE.MeshStandardMaterial;
  bandColor?: THREE.Color;
  claim?: THREE.Group;
  owner: string | null;
  houses: THREE.Object3D[];
  houseCount: number;
  mortgaged: boolean;
}

interface Piece {
  id: string;
  group: THREE.Group;
  height: number;
  tile: number;
  /** True while a walk or jump is moving this piece. */
  moving: boolean;
  rest: { x: number; z: number; s: number };
}

/** New log lines in `next` compared with `prev` (the log is capped, so compare tails). */
function newLines(prev: string[], next: string[]): string[] {
  if (!prev.length) return next.slice(-6);
  const last = prev[prev.length - 1];
  const before = prev[prev.length - 2];
  for (let n = 0; n <= 40 && n < next.length; n++) {
    const i = next.length - 1 - n;
    if (next[i] === last && (before === undefined || i === 0 || next[i - 1] === before)) return next.slice(i + 1);
  }
  return next.slice(-6);
}

export class BoardScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.5, 200);
  private controls: OrbitControls | null = null;
  private opts: SceneOptions;
  private container: HTMLElement;
  private ro: ResizeObserver;

  private tiles: Tile[] = [];
  private pieces = new Map<string, Piece>();
  private dice: THREE.Group[] = [];
  private diceRest = [new THREE.Vector3(-0.5, TRAY_TOP + DIE_SIZE / 2, 1.72), new THREE.Vector3(0.5, TRAY_TOP + DIE_SIZE / 2, 1.9)];
  private decks: Record<'chance' | 'community', THREE.Mesh> = {} as never;
  private rings: Record<'s' | 'w' | 'c', THREE.Mesh> = {} as never;
  private meMarker: THREE.Mesh;
  private sun!: THREE.DirectionalLight;

  private geos = {
    base: baseGeometry(),
    house: houseGeometry(),
    hotel: hotelGeometry(),
    pieces: [0, 1, 2, 3, 4, 5].map(pieceGeometry),
    marks: [0, 1, 2, 3, 4, 5].map((i) => markGeometry(i, 0.135)),
    medal: slab(0.38, 0.38, 0.03, 0.19),
  };
  private mats = {
    white: clay('#FFFDF9', false, 0.7),
    // Seen from above a building is mostly roof, and white stands out on every colour band.
    houseBody: clay('#F3E4DC'),
    houseRoof: clay('#FFFFFF', true, 0.6),
    hotelBody: clay(C.coral),
    hotelRoof: clay('#FFFFFF', false, 0.6),
  };

  private tweens: Tween[] = [];
  private gen = 0;
  private slowFrames = 0;
  private quality = 0;
  private time = 0;
  private lastTs = 0;
  private lastRender = -1000;
  private raf = 0;
  private paused = false;
  private skipDraw = false;
  private disposed = false;
  private compact = false;
  private fontsReady = false;
  private state: GameState | null = null;
  private me = '';
  private view: View = 'angle';
  private polar = ANGLE_POLAR;
  private camBusy = false;
  private hovered = -1;
  private down: { x: number; y: number; t: number } | null = null;
  private ray = new THREE.Raycaster();

  constructor(container: HTMLElement, opts: SceneOptions = {}) {
    this.container = container;
    this.opts = opts;
    // Throws when WebGL is not available; the caller falls back to the flat board.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(0x000000, 0);
    const el = this.renderer.domElement;
    el.style.cssText = 'display:block;width:100%;height:100%;outline:none;';
    el.setAttribute('aria-hidden', 'true');
    container.appendChild(el);

    this.meMarker = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), clay(C.plum, true, 0.5));
    this.meMarker.scale.set(1, 1.5, 1);
    this.meMarker.visible = false;
    this.scene.add(this.meMarker);

    this.buildLights();
    this.buildBoard();
    this.buildDice();

    if (!opts.demo) {
      const c = new OrbitControls(this.camera, el);
      c.enableDamping = true;
      c.dampingFactor = 0.12;
      c.rotateSpeed = 0.55;
      c.zoomSpeed = 0.9;
      c.minPolarAngle = 0.02;
      c.maxPolarAngle = 1.12;
      c.minAzimuthAngle = -0.7;
      c.maxAzimuthAngle = 0.7;
      c.maxTargetRadius = 4.6;
      c.zoomToCursor = true;
      c.target.copy(TARGET);
      c.addEventListener('change', () => {
        c.target.y = 0;
        this.lastRender = -1000;
      });
      this.controls = c;
      el.addEventListener('pointerdown', this.onDown);
      el.addEventListener('pointerup', this.onUp);
      el.addEventListener('pointermove', this.onMove);
      el.addEventListener('pointerleave', this.onLeave);
    } else {
      el.style.pointerEvents = 'none';
    }
    el.addEventListener('webglcontextlost', this.onContextLost);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.placeCamera(this.polar, 0, this.fitDistance(this.polar), TARGET);

    this.loadFonts();
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------------------------------------------------------------- build

  private buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xfff7f0, 0xf3c7b2, 2.05));
    const sun = new THREE.DirectionalLight(0xfffaf2, 1.75);
    sun.position.set(-6.5, 15, 8);
    sun.castShadow = true;
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    const sc = sun.shadow.camera;
    sc.left = -10;
    sc.right = 10;
    sc.top = 10;
    sc.bottom = -10;
    sc.near = 2;
    sc.far = 40;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 5;
    this.scene.add(sun);
    this.sun = sun;
  }

  private buildBoard() {
    const add = (m: THREE.Object3D, cast = true, receive = true) => {
      m.castShadow = cast;
      m.receiveShadow = receive;
      this.scene.add(m);
      return m;
    };

    // The table only catches the board's shadow, so the page colour shows through.
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: C.shadow, opacity: 0.2 }));
    ground.position.y = -0.56;
    add(ground, false, true);

    const lip = new THREE.Mesh(slab(11.9, 11.9, 0.3, 0.62, 0.08), clay(C.tealDeep));
    lip.position.y = -0.56;
    add(lip);
    const plate = new THREE.Mesh(slab(11.9, 11.9, 0.42, 0.62, 0.09), clay(C.teal));
    plate.position.y = -0.42;
    add(plate);
    const tray = new THREE.Mesh(slab(7.86, 7.86, TRAY_TOP, 0.34), clay(C.tray));
    add(tray, false, true);

    // Logo printed on the tray.
    const logo = new THREE.Mesh(
      new THREE.PlaneGeometry(4.5, 4.5 * (196 / 253)).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }),
    );
    logo.position.set(0, TRAY_TOP + 0.004, -1.15);
    this.scene.add(logo);
    const img = new Image();
    img.onload = () => {
      if (this.disposed) return;
      const cv = document.createElement('canvas');
      cv.width = 1012;
      cv.height = 784;
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
      const tex = new THREE.CanvasTexture(cv);
      this.prepTexture(tex);
      const mat = logo.material as THREE.MeshBasicMaterial;
      mat.map = tex;
      mat.opacity = 1;
      mat.needsUpdate = true;
      this.lastRender = -1000;
    };
    img.src = logoUrl;

    // Card decks.
    const deckGeo = slab(1.06, 1.46, 0.17, 0.1, 0.02);
    const deckTop = new THREE.PlaneGeometry(1.06, 1.46).rotateX(-Math.PI / 2);
    for (const kind of ['chance', 'community'] as const) {
      const deck = new THREE.Mesh(deckGeo, clay(kind === 'chance' ? C.saffron : C.surface));
      deck.position.set(kind === 'chance' ? -2.65 : 2.65, TRAY_TOP, 2.2);
      deck.rotation.y = kind === 'chance' ? 0.28 : -0.28;
      const face = new THREE.Mesh(deckTop, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
      face.position.y = 0.174;
      face.name = 'face';
      deck.add(face);
      add(deck);
      this.decks[kind] = deck;
    }

    // Squares.
    const bodyGeo = {
      s: slab(1 - GAP, 1.5 - GAP, TILE_H, 0.11, 0.03),
      w: slab(1.5 - GAP, 1 - GAP, TILE_H, 0.11, 0.03),
      c: slab(1.5 - GAP, 1.5 - GAP, TILE_H, 0.16, 0.03),
    };
    const bandGeo = {
      x: slab(1 - GAP - 0.1, 0.22, 0.05, 0.06, 0.012),
      z: slab(0.22, 1 - GAP - 0.1, 0.05, 0.06, 0.012),
    };
    const labelGeo = {
      s: new THREE.PlaneGeometry(1, 1.5).rotateX(-Math.PI / 2),
      w: new THREE.PlaneGeometry(1.5, 1).rotateX(-Math.PI / 2),
      c: new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2),
    };
    const kindOf = (b: TileBox) => (b.side === 'c' ? 'c' : b.side === 'b' || b.side === 't' ? 's' : 'w');

    for (const sq of BOARD) {
      const box = tileBox(sq.id);
      const k = kindOf(box);
      const bodyMat = clay(sq.id % 9 === 0 ? C.inset : C.surface);
      const body = new THREE.Mesh(bodyGeo[k], bodyMat);
      body.position.set(box.x, 0, box.z);
      body.userData.square = sq.id;
      add(body);

      const label = new THREE.Mesh(labelGeo[k], new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }));
      label.position.set(box.x, TILE_H + 0.004, box.z);
      label.renderOrder = 1;
      this.scene.add(label);

      const tile: Tile = { box, body, bodyMat, label, owner: null, houses: [], houseCount: 0, mortgaged: false };
      if (sq.group) {
        const bb = bandBox(box);
        const bandMat = clay(GROUP_COLORS[sq.group]);
        const band = new THREE.Mesh(bb.alongX ? bandGeo.x : bandGeo.z, bandMat);
        // Pull the band a little toward the middle of the square so it sits inside the rounded edge.
        const nudge = 0.035;
        const nx = box.side === 'l' ? -nudge : box.side === 'r' ? nudge : 0;
        const nz = box.side === 'b' ? nudge : box.side === 't' ? -nudge : 0;
        band.position.set(bb.x + nx, TILE_H - 0.008, bb.z + nz);
        band.userData.square = sq.id;
        add(band);
        tile.bandMat = bandMat;
        tile.bandColor = new THREE.Color(GROUP_COLORS[sq.group]);
      }
      this.tiles.push(tile);
    }

    // Turn highlight: one outline per square shape.
    const ringSize = { s: [1, 1.5], w: [1.5, 1], c: [1.5, 1.5] } as const;
    for (const k of ['s', 'w', 'c'] as const) {
      const [w, d] = ringSize[k];
      const tex = new THREE.CanvasTexture(drawRing(w, d));
      this.prepTexture(tex);
      const ring = new THREE.Mesh(labelGeo[k], new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
      ring.renderOrder = 2;
      ring.visible = false;
      this.scene.add(ring);
      this.rings[k] = ring;
    }
  }

  private buildDice() {
    const body = new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 5, 0.12);
    const pipGeo = new THREE.CircleGeometry(0.062, 20);
    const pipMat = new THREE.MeshBasicMaterial({ color: C.plum, toneMapped: false });
    const mats = diePipMatrices();
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const cube = new THREE.Mesh(body, this.mats.white);
      cube.castShadow = true;
      cube.receiveShadow = true;
      g.add(cube);
      const pips = new THREE.InstancedMesh(pipGeo, pipMat, mats.length);
      mats.forEach((m, k) => pips.setMatrixAt(k, m));
      g.add(pips);
      g.position.copy(this.diceRest[i]);
      g.quaternion.copy(this.dieQuat(i === 0 ? 5 : 3, i === 0 ? 0.25 : -0.35));
      this.scene.add(g);
      this.dice.push(g);
    }
  }

  private prepTexture(t: THREE.Texture) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
  }

  private async loadFonts() {
    try {
      const fonts = document.fonts;
      await Promise.race([
        Promise.all([fonts.load(`600 38px ${FONT_DISPLAY}`, 'Agra'), fonts.load(`700 46px ${FONT_DISPLAY}`, 'Start'), fonts.load(`800 31px ${FONT_BODY}`, '₹240')]),
        new Promise((r) => setTimeout(r, 2500)),
      ]);
    } catch {
      /* draw with whatever font is there */
    }
    if (this.disposed) return;
    this.fontsReady = true;
    this.drawLabels();
  }

  private drawLabels() {
    if (!this.fontsReady) return;
    for (const sq of BOARD) {
      const tile = this.tiles[sq.id];
      const mat = tile.label.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      const tex = new THREE.CanvasTexture(drawLabel(sq, tile.box, this.compact));
      this.prepTexture(tex);
      mat.map = tex;
      mat.opacity = tile.mortgaged ? 0.45 : 1;
      mat.needsUpdate = true;
    }
    for (const kind of ['chance', 'community'] as const) {
      const face = this.decks[kind].getObjectByName('face') as THREE.Mesh;
      const mat = face.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      const tex = new THREE.CanvasTexture(drawDeck(kind));
      this.prepTexture(tex);
      mat.map = tex;
      mat.needsUpdate = true;
    }
    this.lastRender = -1000;
  }

  // ---------------------------------------------------------------- state

  /** Show a game state. With `animate`, new houses and owner marks pop in and pieces slide to their spots. */
  sync(g: GameState, me?: string, animate = false) {
    if (me !== undefined) this.me = me;
    this.state = g;

    // Pieces.
    const alive = new Set(g.players.filter((p) => !p.bankrupt).map((p) => p.id));
    for (const [id, piece] of this.pieces) {
      if (alive.has(id)) continue;
      this.scene.remove(piece.group);
      this.pieces.delete(id);
    }
    for (const p of g.players) {
      if (p.bankrupt || this.pieces.has(p.id)) continue;
      this.pieces.set(p.id, this.makePiece(p.id, p.color, p.pos));
    }
    this.layoutPieces(g, animate);

    // Ownership, buildings, mortgages.
    for (const sq of BOARD) {
      const ps = g.props[sq.id];
      if (!ps) continue;
      const tile = this.tiles[sq.id];
      if (tile.owner !== ps.owner) this.setOwner(tile, ps.owner, g, animate);
      if (tile.houseCount !== ps.houses) this.setHouses(tile, ps.houses, animate);
      if (tile.mortgaged !== ps.mortgaged) this.setMortgaged(tile, ps.mortgaged);
    }

    // Dice faces.
    if (g.dice && !this.tweens.length) {
      g.dice.forEach((v, i) => {
        if (this.dieValue(i) !== v) this.dice[i].quaternion.copy(this.dieQuat(v, i === 0 ? 0.25 : -0.35));
        this.dice[i].position.copy(this.diceRest[i]);
      });
    }
    this.lastRender = -1000;
  }

  private makePiece(id: string, color: string, tile: number): Piece {
    const shape = tokenShape(color);
    const { geo, flat, height } = this.geos.pieces[shape];
    const group = new THREE.Group();
    const base = new THREE.Mesh(this.geos.base, this.mats.white);
    const body = new THREE.Mesh(geo, clay(color, flat, 0.62));
    body.position.y = BASE_H - 0.004;
    for (const m of [base, body]) {
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
    const rest = pieceSlot(tile, 0, 1);
    group.position.set(rest.x, TILE_H, rest.z);
    this.scene.add(group);
    return { id, group, height: height + BASE_H, tile, moving: false, rest };
  }

  private layoutPieces(g: GameState, animate: boolean) {
    const byTile = new Map<number, string[]>();
    for (const p of g.players) if (!p.bankrupt) byTile.set(p.pos, [...(byTile.get(p.pos) ?? []), p.id]);
    for (const [tile, ids] of byTile) {
      ids.forEach((id, k) => {
        const piece = this.pieces.get(id);
        if (!piece || piece.moving) return;
        const slot = pieceSlot(tile, k, ids.length);
        piece.tile = tile;
        piece.rest = slot;
        const gp = piece.group;
        const from = { x: gp.position.x, z: gp.position.z, s: gp.scale.x };
        const far = Math.hypot(from.x - slot.x, from.z - slot.z) > 2.2;
        if (!animate || far) {
          gp.position.set(slot.x, TILE_H, slot.z);
          gp.scale.setScalar(slot.s);
          return;
        }
        if (Math.abs(from.x - slot.x) + Math.abs(from.z - slot.z) + Math.abs(from.s - slot.s) < 0.002) return;
        this.tween(220, (t) => {
          const e = easeOut(t);
          gp.position.x = from.x + (slot.x - from.x) * e;
          gp.position.z = from.z + (slot.z - from.z) * e;
          gp.scale.setScalar(from.s + (slot.s - from.s) * e);
        });
      });
    }
  }

  private setOwner(tile: Tile, owner: string | null, g: GameState, animate: boolean) {
    if (tile.claim) {
      this.scene.remove(tile.claim);
      tile.claim.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.userData.own) {
          m.geometry.dispose();
          (m.material as THREE.Material).dispose();
        }
      });
      tile.claim = undefined;
    }
    tile.owner = owner;
    const p = owner ? g.players.find((x) => x.id === owner) : null;
    if (!p) return;
    const rb = ribbonBox(tile.box);
    const group = new THREE.Group();
    const mat = clay(p.color, false, 0.7);
    const ribbon = new THREE.Mesh(slab(rb.w, rb.d, 0.028, 0.06), mat);
    ribbon.userData.own = true;
    ribbon.receiveShadow = true;
    group.add(ribbon);
    // A medallion in the owner's shape, so ownership never depends on colour alone.
    const medal = new THREE.Mesh(this.geos.medal, this.mats.white);
    const mark = new THREE.Mesh(this.geos.marks[tokenShape(p.color)], mat);
    const spot = medalSpot(tile.box);
    medal.position.set(spot.x - rb.x, 0.004, spot.z - rb.z);
    mark.position.set(spot.x - rb.x, 0.03, spot.z - rb.z);
    medal.receiveShadow = mark.receiveShadow = true;
    group.add(medal, mark);
    group.position.set(rb.x, TILE_H, rb.z);
    this.scene.add(group);
    tile.claim = group;
    if (animate) {
      group.scale.setScalar(0.01);
      this.tween(420, (t) => group.scale.setScalar(Math.max(0.01, backOut(t))));
    }
  }

  private setHouses(tile: Tile, count: number, animate: boolean) {
    const before = tile.houseCount;
    for (const h of tile.houses) this.scene.remove(h);
    tile.houses = [];
    tile.houseCount = count;
    if (!count) return;
    const bb = bandBox(tile.box);
    const nudge = 0.035;
    const cx = bb.x + (tile.box.side === 'l' ? -nudge : tile.box.side === 'r' ? nudge : 0);
    const cz = bb.z + (tile.box.side === 'b' ? nudge : tile.box.side === 't' ? -nudge : 0);
    const y = TILE_H + 0.04;
    const make = (geo: { body: THREE.BufferGeometry; roof: THREE.BufferGeometry }, bodyMat: THREE.Material, roofMat: THREE.Material) => {
      const g = new THREE.Group();
      for (const [geom, mat] of [[geo.body, bodyMat], [geo.roof, roofMat]] as const) {
        const m = new THREE.Mesh(geom, mat);
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
      }
      this.scene.add(g);
      tile.houses.push(g);
      return g;
    };
    if (count === 5) {
      const h = make(this.geos.hotel, this.mats.hotelBody, this.mats.hotelRoof);
      h.position.set(cx, y, cz);
      if (!bb.alongX) h.rotation.y = Math.PI / 2;
      if (animate && before !== 5) this.pop(h);
      return;
    }
    for (let k = 0; k < count; k++) {
      const h = make(this.geos.house, this.mats.houseBody, this.mats.houseRoof);
      const off = (k - (count - 1) / 2) * 0.212;
      h.position.set(cx + (bb.alongX ? off : 0), y, cz + (bb.alongX ? 0 : off));
      if (animate && k >= before) this.pop(h);
    }
  }

  private pop(o: THREE.Object3D) {
    o.scale.setScalar(0.01);
    this.opts.onSfx?.('build');
    this.tween(460, (t) => o.scale.setScalar(Math.max(0.01, backOut(t))));
  }

  private setMortgaged(tile: Tile, on: boolean) {
    tile.mortgaged = on;
    tile.bodyMat.color.set(on ? '#E4D0C7' : C.surface);
    if (tile.bandMat && tile.bandColor) {
      tile.bandMat.color.copy(tile.bandColor);
      if (on) tile.bandMat.color.lerp(new THREE.Color('#BFAFAA'), 0.72);
    }
    const mat = tile.label.material as THREE.MeshBasicMaterial;
    if (mat.map) mat.opacity = on ? 0.45 : 1;
  }

  // ---------------------------------------------------------------- transitions

  /** Finish every running animation at once. */
  private flush() {
    const running = this.tweens;
    this.tweens = [];
    for (const tw of running) {
      tw.fn(1);
      tw.done();
    }
    for (const piece of this.pieces.values()) piece.moving = false;
  }

  /** Animate from one game state to the next: dice, the walk around the board, cards, then settle. */
  async transition(prev: GameState, next: GameState): Promise<void> {
    if (this.disposed) return;
    // A newer transition replaces an older one that is still playing.
    const gen = ++this.gen;
    const stale = () => gen !== this.gen || this.disposed;
    this.flush();
    if (document.hidden) {
      this.sync(next);
      return;
    }
    const lines = newLines(prev.log, next.log);
    const rolled = !!next.dice && lines.some((l) => / rolls \d \+ \d/.test(l));
    const mover = prev.players[prev.turn];
    if (rolled && next.dice) {
      await this.rollDice(next.dice);
      if (stale()) return;
    }

    for (const p of next.players) {
      const before = prev.players.find((x) => x.id === p.id);
      const piece = this.pieces.get(p.id);
      if (!before || !piece || p.bankrupt || before.pos === p.pos) continue;
      piece.moving = true;
      const walked = rolled && mover && p.id === mover.id && lines.some((l) => l.includes(' lands on '));
      if (walked && next.dice) {
        const steps = next.dice[0] + next.dice[1];
        await this.walk(piece, before.pos, steps, stale);
        if (stale()) return;
        const at = (before.pos + steps) % BOARD_SIZE;
        if (at !== p.pos) {
          if (next.lastCard && lines.some((l) => l.includes(' draws '))) await this.pulseDeck(next.lastCard.deck);
          else await this.wait(250);
          if (stale()) return;
          await this.jump(piece, p.pos);
        }
      } else {
        await this.jump(piece, p.pos);
      }
      if (stale()) return;
      piece.moving = false;
    }
    const moved = next.players.some((p) => prev.players.find((x) => x.id === p.id)?.pos !== p.pos);
    if (!moved && next.lastCard && next.lastCard.text !== prev.lastCard?.text && lines.some((l) => l.includes(' draws '))) {
      // A card with no move still gets its moment.
      await this.pulseDeck(next.lastCard.deck);
      if (stale()) return;
    }
    this.sync(next, undefined, true);
  }

  private wait(ms: number) {
    return this.tween(ms, () => {});
  }

  private tween(dur: number, fn: (k: number) => void): Promise<void> {
    if (this.disposed) return Promise.resolve();
    return new Promise((done) => {
      this.tweens.push({ start: this.time, dur: Math.max(1, dur), fn, done });
    });
  }

  private dieQuat(value: number, yaw: number): THREE.Quaternion {
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(DIE_NORMALS[value], up);
    if (value === 6) q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
    return new THREE.Quaternion().setFromAxisAngle(up, yaw).multiply(q);
  }

  /** The value currently facing up on die i. */
  private dieValue(i: number): number {
    let best = 1;
    let bestY = -2;
    for (const [v, n] of Object.entries(DIE_NORMALS)) {
      const y = n.clone().applyQuaternion(this.dice[i].quaternion).y;
      if (y > bestY) {
        bestY = y;
        best = +v;
      }
    }
    return best;
  }

  private async rollDice(values: [number, number]) {
    this.opts.onSfx?.('dice');
    const runs = values.map((v, i) => {
      const die = this.dice[i];
      const rest = this.diceRest[i];
      const yaw = (Math.random() - 0.5) * 0.9;
      const end = this.dieQuat(v, yaw);
      const axis = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.4, Math.random() - 0.5).normalize();
      const turns = (3 + Math.random() * 1.5) * Math.PI * 2;
      const from = new THREE.Vector3(rest.x + (i === 0 ? -2.6 : 2.4) + (Math.random() - 0.5), rest.y, rest.z - 2.6 + Math.random() * 0.8);
      const spin = new THREE.Quaternion();
      return this.tween(1050 + i * 90, (t) => {
        const e = easeOut(t);
        die.position.lerpVectors(from, rest, e);
        // Three decaying bounces.
        const bounce = Math.abs(Math.sin(Math.PI * Math.min(1, t * 1.08) * 3)) * (1 - t) ** 1.6 * 2.1;
        die.position.y = rest.y + bounce;
        spin.setFromAxisAngle(axis, (1 - e) * turns);
        die.quaternion.copy(end).multiply(spin);
      });
    });
    await Promise.all(runs);
    await this.wait(260);
  }

  private async walk(piece: Piece, from: number, steps: number, stale: () => boolean) {
    const dur = steps > 7 ? 150 : 185;
    const gp = piece.group;
    const startS = gp.scale.x;
    for (let s = 1; s <= steps; s++) {
      const tile = (from + s) % BOARD_SIZE;
      const to = pieceSlot(tile, 0, 1);
      const a = { x: gp.position.x, z: gp.position.z };
      this.opts.onSfx?.('hop');
      await this.tween(dur, (t) => {
        const e = easeInOut(t);
        gp.position.x = a.x + (to.x - a.x) * e;
        gp.position.z = a.z + (to.z - a.z) * e;
        gp.position.y = TILE_H + Math.sin(Math.PI * t) * 0.42;
        gp.scale.setScalar(startS + (1 - startS) * Math.min(1, (s - 1 + t) / 2));
        // A little squash as it lands.
        gp.scale.y *= t > 0.85 ? 1 - (t - 0.85) * 0.9 : 1;
      });
      if (stale()) return;
      gp.scale.setScalar(1);
      piece.tile = tile;
    }
    this.opts.onSfx?.('land');
  }

  private async jump(piece: Piece, to: number) {
    const gp = piece.group;
    const a = gp.position.clone();
    const b = pieceSlot(to, 0, 1);
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    this.opts.onSfx?.('hop');
    await this.tween(420 + dist * 55, (t) => {
      const e = easeInOut(t);
      gp.position.x = a.x + (b.x - a.x) * e;
      gp.position.z = a.z + (b.z - a.z) * e;
      gp.position.y = TILE_H + Math.sin(Math.PI * t) * (0.8 + dist * 0.16);
    });
    piece.tile = to;
    this.opts.onSfx?.('land');
  }

  private async pulseDeck(kind: 'chance' | 'community') {
    const deck = this.decks[kind];
    this.opts.onSfx?.('card');
    await this.tween(520, (t) => {
      deck.position.y = TRAY_TOP + Math.sin(Math.PI * t) * 0.5;
      deck.rotation.z = Math.sin(Math.PI * 2 * t) * 0.12;
    });
    deck.position.y = TRAY_TOP;
    deck.rotation.z = 0;
  }

  // ---------------------------------------------------------------- camera

  private placeCamera(polar: number, azimuth: number, dist: number, target: THREE.Vector3) {
    const s = Math.sin(polar);
    this.camera.position.set(target.x + dist * s * Math.sin(azimuth), target.y + dist * Math.cos(polar), target.z + dist * s * Math.cos(azimuth));
    this.camera.lookAt(target);
    this.controls?.target.copy(target);
    this.controls?.update();
  }

  /** Distance at which the whole board fits the canvas for a given tilt. */
  private fitDistance(polar: number): number {
    const cam = this.camera.clone();
    const pts: THREE.Vector3[] = [];
    for (const x of [-6, 6]) for (const z of [-6, 6]) for (const y of [-0.5, 0.75]) pts.push(new THREE.Vector3(x, y, z));
    const fits = (dist: number) => {
      cam.position.set(TARGET.x, TARGET.y + dist * Math.cos(polar), TARGET.z + dist * Math.sin(polar));
      cam.lookAt(TARGET);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      return pts.every((p) => {
        const v = p.clone().project(cam);
        return Math.abs(v.x) <= 0.985 && Math.abs(v.y) <= 0.985;
      });
    };
    let lo = 6;
    let hi = 160;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  private applyZoomLimits() {
    if (!this.controls) return;
    const fit = this.fitDistance(this.polar);
    this.controls.minDistance = fit * 0.36;
    this.controls.maxDistance = fit * 1.04;
  }

  /** Tilted table view or straight-down map view. */
  setView(view: View) {
    if (view === this.view || this.opts.demo) return;
    this.view = view;
    const c = this.controls!;
    const from = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(c.target));
    const fromTarget = c.target.clone();
    this.polar = view === 'top' ? TOP_POLAR : this.anglePolar();
    const toDist = this.fitDistance(this.polar);
    c.enabled = false;
    c.minDistance = 0;
    c.maxDistance = Infinity;
    this.camBusy = true;
    const target = new THREE.Vector3();
    this.tween(650, (t) => {
      const e = easeInOut(t);
      target.lerpVectors(fromTarget, TARGET, e);
      this.placeCamera(from.phi + (this.polar - from.phi) * e, from.theta * (1 - e), from.radius + (toDist - from.radius) * e, target);
    }).then(() => {
      this.camBusy = false;
      c.enabled = true;
      this.applyZoomLimits();
    });
  }

  /** Tall, narrow canvases (phones) look further down on the table, so squares stay readable. */
  private anglePolar() {
    return this.camera.aspect < 0.95 && !this.opts.demo ? 0.5 : ANGLE_POLAR;
  }

  private resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    const oldFit = this.controls ? this.controls.maxDistance / 1.04 : 0;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const wanted = this.view === 'top' ? TOP_POLAR : this.anglePolar();
    const retilt = wanted !== this.polar;
    this.polar = wanted;
    const fit = this.fitDistance(this.polar);
    if (this.controls && oldFit > 0 && isFinite(oldFit) && !this.camBusy && !retilt) {
      // Keep the player's zoom level when the window changes size.
      const off = this.camera.position.clone().sub(this.controls.target);
      off.multiplyScalar(fit / oldFit);
      this.camera.position.copy(this.controls.target).add(off);
    } else if (!this.camBusy) {
      this.placeCamera(this.polar, 0, fit, TARGET);
    }
    this.applyZoomLimits();
    const compact = w < 560;
    if (compact !== this.compact) {
      this.compact = compact;
      this.drawLabels();
    }
    this.lastRender = -1000;
  }

  // ---------------------------------------------------------------- input

  private pick(e: PointerEvent): number {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const hit = this.ray.intersectObjects(this.tiles.map((t) => t.body), false)[0];
    return hit ? (hit.object.userData.square as number) : -1;
  }

  private onDown = (e: PointerEvent) => {
    this.down = { x: e.clientX, y: e.clientY, t: performance.now() };
  };

  private onUp = (e: PointerEvent) => {
    const d = this.down;
    this.down = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 7 || performance.now() - d.t > 600) return;
    const sq = this.pick(e);
    if (sq >= 0) this.opts.onSelect?.(sq);
  };

  private onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || this.down) return;
    this.setHover(this.pick(e));
  };

  private onLeave = () => this.setHover(-1);

  private setHover(sq: number) {
    if (sq === this.hovered) return;
    if (this.hovered >= 0) this.tiles[this.hovered].bodyMat.emissive.set(0x000000);
    this.hovered = sq;
    if (sq >= 0) this.tiles[sq].bodyMat.emissive.set(0x3a2408);
    this.renderer.domElement.style.cursor = sq >= 0 ? 'pointer' : 'grab';
    this.lastRender = -1000;
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.opts.onLost?.();
  };

  // ---------------------------------------------------------------- frame loop

  private loop = (ts: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (this.paused) return;
    // Animations follow the real clock, so a slow device drops frames instead of running in slow motion.
    const dt = Math.min(250, this.lastTs ? ts - this.lastTs : 16);
    this.lastTs = ts;
    // Idle: 30 frames a second is plenty for a gentle bob. Moving: every frame.
    const busy = this.tweens.length > 0 || this.down !== null;
    this.time += dt;
    if (!busy && this.time - this.lastRender < 32) return;
    this.frame();
  };

  private frame() {
    // Tweens. Follow-up tweens are queued by promise callbacks, which run after this frame.
    if (this.tweens.length) {
      const running = this.tweens;
      this.tweens = [];
      for (const tw of running) {
        const k = Math.min(1, (this.time - tw.start) / tw.dur);
        tw.fn(k);
        if (k >= 1) tw.done();
        else this.tweens.push(tw);
      }
    }

    const g = this.state;
    const t = this.time / 1000;
    // The piece whose turn it is floats a little; everyone else stands still.
    const turnId = g && g.phase !== 'over' ? g.players[g.turn]?.id : g?.winner;
    for (const piece of this.pieces.values()) {
      if (piece.moving) continue;
      const lift = piece.id === turnId ? (g?.phase === 'over' ? Math.abs(Math.sin(t * 5)) * 0.5 : (Math.sin(t * 3.2) * 0.5 + 0.5) * 0.09) : 0;
      piece.group.position.y = TILE_H + lift;
    }
    // Highlight under the current player.
    const turnPiece = turnId ? this.pieces.get(turnId) : undefined;
    for (const k of ['s', 'w', 'c'] as const) this.rings[k].visible = false;
    if (turnPiece && g && g.phase !== 'over') {
      const box = this.tiles[turnPiece.tile].box;
      const ring = this.rings[box.side === 'c' ? 'c' : box.side === 'b' || box.side === 't' ? 's' : 'w'];
      ring.visible = true;
      ring.position.set(box.x, TILE_H + 0.008, box.z);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.72 + Math.sin(t * 3.2) * 0.28;
    }
    // A marker over your own piece.
    const mine = this.pieces.get(this.me);
    this.meMarker.visible = !!mine && !this.opts.demo;
    if (mine) {
      const p = mine.group.position;
      this.meMarker.position.set(p.x, p.y + mine.height * mine.group.scale.y + 0.3 + Math.sin(t * 2.4) * 0.05, p.z);
      this.meMarker.rotation.y = t * 1.4;
    }

    if (this.opts.demo) {
      this.placeCamera(this.polar, Math.sin(t * 0.22) * 0.4, this.fitDistance(this.polar) * 1.13, TARGET);
    } else if (!this.camBusy) {
      this.controls?.update();
    }
    if (!this.skipDraw) {
      const t0 = performance.now();
      this.renderer.render(this.scene, this.camera);
      if (!this.paused) this.watchSpeed(performance.now() - t0);
    }
    this.lastRender = this.time;
  }

  /** Step the picture quality down when frames keep taking too long. */
  private watchSpeed(ms: number) {
    this.slowFrames = ms > 34 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2);
    if (this.slowFrames < 24 || this.quality >= 3) return;
    this.slowFrames = 0;
    this.quality++;
    if (this.quality === 1) {
      this.renderer.setPixelRatio(1);
      this.resize();
    } else if (this.quality === 2) {
      this.sun.shadow.mapSize.set(1024, 1024);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    } else {
      this.renderer.shadowMap.enabled = false;
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m) m.needsUpdate = true;
      });
    }
  }

  /** For tests: stop the clock, then step it by hand. */
  pause(on = true) {
    this.paused = on;
    this.lastTs = 0;
  }

  /** For tests: move time forward in small steps and draw one frame at the end. */
  async advance(ms: number) {
    const steps = Math.max(1, Math.round(ms / 16));
    for (let i = 0; i < steps; i++) {
      this.time += ms / steps;
      this.skipDraw = i < steps - 1;
      this.frame();
      // Let promise callbacks queue the next tween before the clock moves again.
      await new Promise((r) => setTimeout(r, 0));
    }
    this.skipDraw = false;
  }

  get idle() {
    return this.tweens.length === 0;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    for (const tw of this.tweens) tw.done();
    this.tweens = [];
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerleave', this.onLeave);
    el.removeEventListener('webglcontextlost', this.onContextLost);
    this.controls?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry?.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        (mat as THREE.MeshBasicMaterial).map?.dispose();
        mat?.dispose();
      }
    });
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
    el.remove();
  }
}
