import * as THREE from "three";
import { CHRISTMAS, TOWN } from "./config";
import { outline, sign } from "./toon";

// Christmas in the town (see town.ts): coloured string lights swagged along
// every building and across the street between the lamp posts, wreaths on the
// doors and lamp posts, snow on the roofs, a "MERRY CHRISTMAS" banner, a big
// decorated tree in a little plaza across from the factory's middle window,
// and snow falling over it all.
//
// Everything except the falling snow is built before the town merges its
// meshes, so hundreds of bulbs cost a handful of draws. The bulbs share four
// materials, one per colour, and twinkle by dimming each colour in turn.

/** Where a building stands, for hanging things on it. */
export interface BuildingSpot {
  cx: number;
  w: number;
  h: number;
  d: number;
  /** World x of its front door. */
  doorX: number;
  gable: boolean;
}

/** A street lamp: post at (x, z); `face` is which way (±z) its arm reaches over the road. */
export interface LampSpot {
  x: number;
  z: number;
  face: number;
}

type Part = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, ink?: number) => THREE.Mesh;

const BULBS = [0xff3b3b, 0x3bff6b, 0xffd23b, 0x3bb6ff];
const EVERGREEN = 0x2e7d32;
const RIBBON = 0xd32f2f;
const SNOW = 0xf7fbff;
const WIRE = 0x263238;

export class Christmas {
  private bulbMats: THREE.MeshBasicMaterial[];
  private bulbGeo = new THREE.SphereGeometry(0.09, 6, 4);
  private snow: THREE.Points;
  private flakes: Float32Array;
  private time = 0;

  constructor(
    private group: THREE.Group,
    private part: Part,
    buildings: BuildingSpot[],
    lamps: LampSpot[]
  ) {
    this.bulbMats = BULBS.map((c) => new THREE.MeshBasicMaterial({ color: c, fog: false }));
    for (const b of buildings) this.dressBuilding(b);
    this.dressLamps(lamps);
    this.buildTree();
    this.buildBanner(lamps);
    [this.snow, this.flakes] = this.buildSnowfall();
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    // Twinkle: each colour brightens and dims in turn.
    this.bulbMats.forEach((m, i) => {
      const k = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.2 - i * (Math.PI / 2)));
      m.color.setHex(BULBS[i]).multiplyScalar(k);
    });

    // Snow drifts down and wraps back to the top.
    const p = this.flakes;
    const top = CHRISTMAS.snowTop;
    for (let i = 0; i < p.length; i += 3) {
      const k = i / 3;
      p[i + 1] -= (0.7 + (k % 7) * 0.08) * dt;
      p[i] += Math.sin(t * 0.8 + k) * 0.25 * dt;
      if (p[i + 1] < 0) p[i + 1] += top;
    }
    this.snow.geometry.attributes.position.needsUpdate = true;
  }

  // -------------------------------------------------------------- lights ---

  /** A string of bulbs hanging from `a` to `b`, sagging `sag` metres in the middle, on a thin wire. */
  private string(a: THREE.Vector3, b: THREE.Vector3, sag: number, gap = 0.45): void {
    const at = (u: number) => a.clone().lerp(b, u).setY(a.y + (b.y - a.y) * u - sag * 4 * u * (1 - u));
    const n = Math.max(2, Math.round(a.distanceTo(b) / gap));
    for (let i = 1; i < n; i++) this.bulb(at(i / n), i);
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => at(i / 8)));
    this.part(new THREE.TubeGeometry(curve, 16, 0.015, 4), WIRE, 0, 0, 0, 0);
  }

  private bulb(p: THREE.Vector3, i: number): void {
    const m = new THREE.Mesh(this.bulbGeo, this.bulbMats[i % BULBS.length]);
    m.position.copy(p);
    this.group.add(m);
  }

  // ----------------------------------------------------------- buildings ---

  private dressBuilding(b: BuildingSpot): void {
    const z = TOWN.buildingsZ - 0.15;
    // Swags of lights just under the cornice.
    const y = b.h - 0.75;
    const swags = Math.max(2, Math.round(b.w / 2.2));
    const x0 = b.cx - b.w / 2 + 0.2;
    const step = (b.w - 0.4) / swags;
    for (let s = 0; s < swags; s++) {
      this.string(new THREE.Vector3(x0 + s * step, y, z), new THREE.Vector3(x0 + (s + 1) * step, y, z), 0.3);
    }
    // A wreath on the door.
    this.wreath(b.doorX, 1.65, TOWN.buildingsZ - 0.08, 0.3);
    // Snow on the roof.
    const zc = TOWN.buildingsZ + b.d / 2;
    if (b.gable) {
      // A thin white slab lying on each slope of the pointy roof.
      const run = b.d / 2 + 0.3;
      const a = Math.atan2(2.4, run);
      const len = Math.hypot(run, 2.4);
      for (const side of [-1, 1]) {
        const slab = this.part(new THREE.BoxGeometry(b.w + 0.5, 0.14, len * 0.92), SNOW, 0, 0, 0, 0.02);
        // Halfway up the slope, nudged out along its surface normal.
        slab.position.set(b.cx, b.h + 1.2 + Math.cos(a) * 0.08, zc + side * (run / 2 + Math.sin(a) * 0.08));
        slab.rotation.x = side * a;
      }
    } else {
      this.part(new THREE.BoxGeometry(b.w - 0.1, 0.16, b.d - 0.7), SNOW, b.cx, b.h + 0.08, zc, 0.02);
    }
  }

  /** An evergreen ring with a red bow on top, facing the factory (−z), at (x, y, z). */
  private wreath(x: number, y: number, z: number, r: number): void {
    const ring = this.part(new THREE.TorusGeometry(r, r * 0.32, 6, 14), EVERGREEN, x, y, z, 0.02);
    ring.rotation.z = 0.3;
    // Red berries round the ring.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.6;
      this.part(new THREE.SphereGeometry(r * 0.12, 6, 4), RIBBON, x + Math.cos(a) * r, y + Math.sin(a) * r, z - r * 0.3, 0);
    }
    // The bow: two loops and a knot.
    for (const s of [-1, 1]) {
      const loop = this.part(new THREE.BoxGeometry(r * 0.55, r * 0.35, r * 0.2), RIBBON, x + s * r * 0.3, y + r * 0.95, z - r * 0.25, 0.015);
      loop.rotation.z = s * 0.35;
    }
    this.part(new THREE.BoxGeometry(r * 0.22, r * 0.22, r * 0.25), RIBBON, x, y + r * 0.95, z - r * 0.3, 0.015);
  }

  // --------------------------------------------------------------- lamps ---

  private dressLamps(lamps: LampSpot[]): void {
    const far = lamps.filter((l) => l.face < 0);
    const near = lamps.filter((l) => l.face > 0);
    for (const l of lamps) {
      // A wreath on each post, on the side facing the road.
      const ring = this.part(new THREE.TorusGeometry(0.28, 0.09, 6, 14), EVERGREEN, l.x, 3.1, l.z + l.face * 0.14, 0.02);
      ring.rotation.y = l.face > 0 ? Math.PI : 0;
      this.part(new THREE.BoxGeometry(0.24, 0.16, 0.08), RIBBON, l.x, 3.4, l.z + l.face * 0.2, 0.015);
    }
    // Lights strung across the street, each far lamp to the nearest lamp on the near side.
    for (const f of far) {
      const n = near.reduce((best, c) => (Math.abs(c.x - f.x) < Math.abs(best.x - f.x) ? c : best), near[0]);
      if (!n) continue;
      this.string(new THREE.Vector3(f.x, 4.5, f.z), new THREE.Vector3(n.x, 4.5, n.z), 0.9, 0.6);
    }
  }

  /** "MERRY CHRISTMAS" hung between two lamps on the far side, facing the factory. */
  private buildBanner(lamps: LampSpot[]): void {
    const far = lamps.filter((l) => l.face < 0).sort((a, b) => a.x - b.x);
    // The pair of lamps nearest CHRISTMAS.bannerX.
    let i = 0;
    for (let k = 0; k < far.length - 1; k++) {
      const mid = (far[k].x + far[k + 1].x) / 2;
      const best = (far[i].x + far[i + 1].x) / 2;
      if (Math.abs(mid - CHRISTMAS.bannerX) < Math.abs(best - CHRISTMAS.bannerX)) i = k;
    }
    const [a, b] = [far[i], far[i + 1]];
    const cx = (a.x + b.x) / 2;
    const width = Math.min(8, b.x - a.x - 3);
    const banner = sign("MERRY CHRISTMAS", 0xc62828, width);
    (banner.material as THREE.MeshBasicMaterial).fog = false;
    (banner.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
    banner.rotation.y = Math.PI;
    banner.position.set(cx, 4.1, a.z);
    this.group.add(banner);
    // Ropes from each lamp's head to the banner's top corners.
    const top = 4.1 + width / 8;
    for (const [l, s] of [[a, -1], [b, 1]] as const) {
      this.string(new THREE.Vector3(l.x, 4.5, l.z), new THREE.Vector3(cx + (s * width) / 2, top, l.z), 0.15, 0.5);
    }
  }

  // ---------------------------------------------------------------- tree ---

  /** A big Christmas tree in the plaza: tiers of green, lights, baubles, a star, presents. */
  private buildTree(): void {
    const x = CHRISTMAS.treeX;
    const z = TOWN.buildingsZ + 4.5;
    // Paving for the plaza, level with the sidewalk.
    const pave = this.part(new THREE.PlaneGeometry(CHRISTMAS.plazaWidth, 10).rotateX(-Math.PI / 2), 0xbdb5a6, x, 0.12, TOWN.buildingsZ + 5, 0);
    pave.receiveShadow = true;

    this.part(new THREE.CylinderGeometry(0.4, 0.5, 1.4, 10), 0x6d4c41, x, 0.7, z, 0.04);
    // Tiers: base height, height, radius.
    const tiers: Array<[number, number, number]> = [
      [1.0, 3.2, 3.3],
      [3.0, 3.0, 2.7],
      [4.8, 2.7, 2.0],
      [6.4, 2.4, 1.35],
    ];
    for (const [base, h, r] of tiers) this.part(new THREE.ConeGeometry(r, h, 14), 0x1b5e20, x, base + h / 2, z, 0.06);
    // How wide the tree is at height y: the widest tier there.
    const radiusAt = (y: number) =>
      tiers.reduce((best, [base, h, r]) => (y >= base && y <= base + h ? Math.max(best, r * (1 - (y - base) / h)) : best), 0);

    // Baubles near the bottom edge of each tier.
    const baubles = [0xe53935, 0xffd54f, 0x1e88e5, 0xeceff1, 0x8e24aa];
    let k = 0;
    for (const [base, h] of tiers) {
      const y = base + h * 0.18;
      const r = radiusAt(y) + 0.08;
      const n = Math.round(r * 3);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + base;
        this.part(new THREE.SphereGeometry(0.2, 10, 8), baubles[k++ % baubles.length], x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0.02);
      }
    }
    // Lights spiralling up the tree.
    const turns = 5;
    const count = 90;
    for (let i = 0; i < count; i++) {
      const u = i / count;
      const y = 1.3 + u * 7.4;
      const r = radiusAt(y) + 0.05;
      if (r <= 0.1) continue;
      const a = u * turns * Math.PI * 2;
      this.bulb(new THREE.Vector3(x + Math.cos(a) * r, y, z + Math.sin(a) * r), i);
    }
    // A gold star on top, glowing (unlit).
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 ? 0.28 : 0.7;
      if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.18, bevelEnabled: false });
    starGeo.center();
    const starMesh = new THREE.Mesh(starGeo, new THREE.MeshBasicMaterial({ color: 0xffe066, fog: false }));
    starMesh.position.set(x, 9.3, z);
    outline(starMesh, 0.04);
    this.group.add(starMesh);

    // Presents round the trunk, each with a ribbon cross.
    const presents: Array<[number, number, number, number, number]> = [
      [-1.6, -1.2, 0.9, 0xe53935, 0xffd54f],
      [1.3, -1.6, 0.7, 0x1e88e5, 0xeceff1],
      [2.2, 0.2, 0.8, 0xffd54f, 0xd32f2f],
      [-2.3, 0.6, 0.6, 0x43a047, 0xd32f2f],
      [-0.2, -2.3, 0.65, 0x8e24aa, 0xffd54f],
      [0.9, 2.0, 0.75, 0xff7043, 0x1e88e5],
    ];
    for (const [dx, dz, s, box, ribbon] of presents) {
      const px = x + dx;
      const pz = z + dz;
      this.part(new THREE.BoxGeometry(s, s * 0.8, s), box, px, 0.12 + s * 0.4, pz, 0.03);
      this.part(new THREE.BoxGeometry(s + 0.04, s * 0.8 + 0.04, 0.12), ribbon, px, 0.12 + s * 0.4, pz, 0);
      this.part(new THREE.BoxGeometry(0.12, s * 0.8 + 0.04, s + 0.04), ribbon, px, 0.12 + s * 0.4, pz, 0);
    }
  }

  // ---------------------------------------------------------------- snow ---

  /** Flakes falling over the town (outside the factory, across the street). */
  private buildSnowfall(): [THREE.Points, Float32Array] {
    const n = CHRISTMAS.flakes;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      p[i * 3] = -70 + Math.random() * 140;
      p[i * 3 + 1] = Math.random() * CHRISTMAS.snowTop;
      p[i * 3 + 2] = TOWN.roadFrom - 2 + Math.random() * 40;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(p, 3));
    // A soft round dot for each flake.
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(16, 16, 2, 16, 16, 15);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ size: 0.3, map: tex, transparent: true, depthWrite: false, fog: false })
    );
    points.frustumCulled = false;
    this.group.add(points);
    return [points, p];
  }
}
