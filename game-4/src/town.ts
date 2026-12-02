import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CHRISTMAS, ROOM, TOWN } from "./config";
import { type BuildingSpot, Christmas, type LampSpot } from "./christmas";
import { outline, sign, toon } from "./toon";

// The town outside the front windows: a sidewalk along the factory, a street,
// and a row of shops and houses across it, with street lamps and parked cars.
// The street runs along x, the whole way to the horizon.
//
// Nothing out here takes fog. Indoors the fog is the factory's dark brown, so
// fogged buildings and roads seen through the windows would go muddy. The
// buildings are close enough to need no haze at all; the road and sidewalks
// fade into the same pale haze the grass does (see Field.buildLand), so they
// melt into the horizon instead of stopping short.
//
// Nothing here casts shadows either: the sun's shadow box follows the worker
// and would chop building shadows off at its edges.
//
// None of it moves, so once it's built, every piece that shares a material is
// merged into one mesh (see bake): hundreds of boxes become a few dozen draws,
// which matters on the iPad. Painted building fronts and shop signs each have
// their own picture, so they stay separate.

const HORIZON = new THREE.Color(0xd6f0ff);
const GRASS = new THREE.Color(0x8bc34a);
const HAZE = GRASS.clone().lerp(HORIZON, 0.85);
const LENGTH = 300;

const SHOPS = ["BAKERY", "BOOKS", "TOYS", "DINER", "HARDWARE", "FLOWERS", "BARBER", "CANDY", "CAFE", "PETS", "SHOES", "ICE CREAM"];
const WALLS = [0xe57373, 0x64b5f6, 0xffd54f, 0x81c784, 0xba68c8, 0xffb74d, 0x4db6ac, 0xf06292, 0xd7ccc8, 0x90a4ae];
const AWNINGS = [0xd32f2f, 0x1976d2, 0x388e3c, 0xf57c00, 0x7b1fa2, 0x00897b];
const CARS = [0xe53935, 0x1e88e5, 0xfdd835, 0x43a047, 0xffffff, 0xff7043];

export class Town {
  readonly group = new THREE.Group();
  private mats = new Map<number, THREE.MeshToonMaterial>();
  private rand = mulberry32(7);
  private buildings: BuildingSpot[] = [];
  private lamps: LampSpot[] = [];
  private christmas: Christmas;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.buildStreet();
    this.buildBuildings();
    this.buildLamps();
    this.buildCars();
    this.christmas = new Christmas(this.group, (geo, color, x, y, z, ink) => this.part(geo, color, x, y, z, ink), this.buildings, this.lamps);
    this.bake();
  }

  /** Twinkling lights and falling snow. */
  update(dt: number): void {
    this.christmas.update(dt);
  }

  /** Merge every plain mesh that shares a material into one. */
  private bake(): void {
    this.group.updateMatrixWorld(true);
    const buckets = new Map<THREE.Material, THREE.Mesh[]>();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh) return;
      const mat = m.material as THREE.Material;
      buckets.set(mat, [...(buckets.get(mat) ?? []), m]);
    });
    const merged: THREE.Mesh[] = [];
    const gone = new Set<THREE.Object3D>();
    for (const [mat, meshes] of buckets) {
      if (meshes.length < 2) continue;
      const geos = meshes.map((m) => {
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        for (const name of Object.keys(g.attributes)) if (!["position", "normal", "color"].includes(name)) g.deleteAttribute(name);
        return g.applyMatrix4(m.matrixWorld);
      });
      const geo = mergeGeometries(geos);
      geos.forEach((g) => g.dispose());
      if (!geo) continue;
      const one = new THREE.Mesh(geo, mat);
      one.receiveShadow = meshes[0].receiveShadow;
      merged.push(one);
      meshes.forEach((m) => gone.add(m));
    }
    for (const m of gone) {
      // Ink hulls ride along as children of their shape; keep any that aren't
      // being merged by moving them up first.
      for (const child of [...m.children]) if (!gone.has(child)) this.group.attach(child);
      m.removeFromParent();
    }
    this.group.add(...merged);
  }

  /** A cel-shaded material that ignores fog, one per colour. */
  private mat(color: number): THREE.MeshToonMaterial {
    let m = this.mats.get(color);
    if (!m) {
      // The shared toon look (its banded ramp), minus the fog.
      m = toon(color).clone();
      m.fog = false;
      this.mats.set(color, m);
    }
    return m;
  }

  /** An outlined, fog-free shape, placed and added to the town. */
  private part(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, ink = 0.04): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, this.mat(color));
    mesh.position.set(x, y, z);
    if (ink > 0) outline(mesh, ink);
    this.group.add(mesh);
    return mesh;
  }

  // -------------------------------------------------------------- street ---

  private buildStreet(): void {
    const s = TOWN;
    // Flat strips along x that fade into the haze toward each end.
    const strip = (z0: number, z1: number, color: number, y = 0) => {
      const geo = new THREE.PlaneGeometry(LENGTH, z1 - z0, 60, 1);
      geo.rotateX(-Math.PI / 2);
      const zc = (z0 + z1) / 2;
      hazeColors(geo, new THREE.Color(color), zc);
      const m = new THREE.Mesh(geo, this.fadeMat());
      m.position.set(0, y, zc);
      m.receiveShadow = true;
      this.group.add(m);
    };
    const curb = (z: number) => {
      const geo = new THREE.BoxGeometry(LENGTH, 0.16, 0.25, 60, 1, 1);
      hazeColors(geo, new THREE.Color(0xd8d2c4), z);
      const m = new THREE.Mesh(geo, this.fadeMat());
      m.position.set(0, 0.08, z);
      this.group.add(m);
    };
    strip(ROOM.halfZ + 1, s.roadFrom, 0xbdb5a6, 0.12);
    strip(s.roadFrom, s.roadTo, 0x4a4f57, 0.01);
    strip(s.roadTo, s.buildingsZ, 0xbdb5a6, 0.12);
    curb(s.roadFrom);
    curb(s.roadTo);

    // Dashed yellow centre line, and joints in the sidewalk paving, near the factory.
    const mid = (s.roadFrom + s.roadTo) / 2;
    const dashes: THREE.Vector3[] = [];
    for (let x = -80; x <= 80; x += 6) dashes.push(new THREE.Vector3(x, 0.02, mid));
    this.instanced(new THREE.PlaneGeometry(2.6, 0.22).rotateX(-Math.PI / 2), 0xffd54f, dashes);
    const joints: THREE.Vector3[] = [];
    for (let x = -80; x <= 80; x += 2) {
      joints.push(new THREE.Vector3(x, 0.125, (ROOM.halfZ + 1 + s.roadFrom) / 2));
      joints.push(new THREE.Vector3(x + 1, 0.125, (s.roadTo + s.buildingsZ) / 2));
    }
    const near = s.roadFrom - ROOM.halfZ - 1;
    this.instanced(new THREE.PlaneGeometry(0.05, near).rotateX(-Math.PI / 2), 0x9e9789, joints);
  }

  /** Fog-free toon material that takes its colour from the vertices. */
  private fadeMat(): THREE.MeshToonMaterial {
    const m = this.mat(0xffffff).clone();
    m.vertexColors = true;
    return m;
  }

  private instanced(geo: THREE.BufferGeometry, color: number, at: THREE.Vector3[]): void {
    const mesh = new THREE.InstancedMesh(geo, this.mat(color), at.length);
    const m = new THREE.Matrix4();
    at.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  // ----------------------------------------------------------- buildings ---

  private buildBuildings(): void {
    const r = this.rand;
    let x = TOWN.fromX;
    let shop = 0;
    let i = 0;
    const plaza0 = CHRISTMAS.treeX - CHRISTMAS.plazaWidth / 2;
    const plaza1 = CHRISTMAS.treeX + CHRISTMAS.plazaWidth / 2;
    while (x < TOWN.toX) {
      const w = 6 + Math.floor(r() * 5);
      // Leave the plaza open for the Christmas tree.
      if (x + w > plaza0 && x < plaza1) {
        x = plaza1 + 0.2;
        continue;
      }
      const floors = 2 + Math.floor(r() * 3);
      const name = r() < 0.75 ? SHOPS[shop++ % SHOPS.length] : null;
      this.building(x + w / 2, w, floors, WALLS[i % WALLS.length], name, r() < 0.4);
      x += w + (r() < 0.35 ? 1.6 : 0.2);
      i++;
    }
  }

  /** One building, its front on TOWN.buildingsZ, facing the factory. */
  private building(cx: number, w: number, floors: number, color: number, shop: string | null, gable: boolean): void {
    const r = this.rand;
    const h = floors * 3.2 + 0.6;
    const d = 8 + Math.floor(r() * 3);
    const z0 = TOWN.buildingsZ;
    const body = new THREE.Color(color);
    const darker = body.clone().multiplyScalar(0.78).getHex();
    this.part(new THREE.BoxGeometry(w, h, d), darker, cx, h / 2, z0 + d / 2, 0.06);
    this.buildings.push({ cx, w, h, d, doorX: cx + w / 2 - w * 0.78, gable });

    // The front, painted on a canvas: windows, door, shop window, cornice.
    // Unlit, so it stays bright even though the sun is behind it.
    const front = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: facade(w, h, floors, color, shop !== null, r), fog: false })
    );
    front.rotation.y = Math.PI;
    front.position.set(cx, h / 2, z0 - 0.02);
    this.group.add(front);

    // Roof: a pointy one, or a flat one with a ledge and odds and ends on top.
    if (gable) {
      const shape = new THREE.Shape([new THREE.Vector2(-d / 2 - 0.3, 0), new THREE.Vector2(d / 2 + 0.3, 0), new THREE.Vector2(0, 2.4)]);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: w + 0.4, bevelEnabled: false });
      geo.center();
      geo.rotateY(Math.PI / 2);
      this.part(geo, r() < 0.5 ? 0x8d3b2f : 0x546e7a, cx, h + 1.2, z0 + d / 2, 0.05);
    } else {
      this.part(new THREE.BoxGeometry(w + 0.3, 0.5, 0.3), darker, cx, h + 0.25, z0 + 0.15, 0.03);
      this.part(new THREE.BoxGeometry(w + 0.3, 0.5, 0.3), darker, cx, h + 0.25, z0 + d - 0.15, 0.03);
      if (r() < 0.5) {
        // A rooftop water tank on legs.
        const tx = cx + (r() - 0.5) * (w - 3);
        this.part(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 12), 0x8d6e63, tx, h + 2.2, z0 + d / 2, 0.04);
        this.part(new THREE.ConeGeometry(1, 0.6, 12), 0x5d4037, tx, h + 3.3, z0 + d / 2, 0.03);
        for (const [lx, lz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]] as const)
          this.part(new THREE.BoxGeometry(0.1, 1.4, 0.1), 0x37474f, tx + lx, h + 0.7, z0 + d / 2 + lz, 0);
      } else {
        this.part(new THREE.BoxGeometry(1.4, 0.9, 1.2), 0xb0bec5, cx + (r() - 0.5) * (w - 2), h + 0.45, z0 + d * 0.6, 0.03);
      }
      // A chimney.
      this.part(new THREE.BoxGeometry(0.6, 1.4, 0.6), 0xa1887f, cx + (r() - 0.5) * (w - 1.5), h + 0.7, z0 + d - 1.2, 0.03);
    }

    // The front is seen from the street, so the canvas's left edge is at +x:
    // something `u` metres in from the canvas's left is at world x = cx + w/2 - u.
    const at = (u: number) => cx + w / 2 - u;
    if (shop) {
      // An awning over the shop window, and the shop's name above it.
      const awning = this.part(
        new THREE.BoxGeometry(w * 0.62 - 0.2, 0.1, 1.3),
        AWNINGS[Math.floor(r() * AWNINGS.length)],
        at((0.5 + w * 0.62) / 2),
        2.7,
        z0 - 0.6,
        0.03
      );
      awning.rotation.x = -0.35; // its outer edge dips toward the street
      const board = sign(shop, 0x37474f, Math.min(w * 0.6, 3.2));
      (board.material as THREE.MeshBasicMaterial).fog = false;
      board.rotation.y = Math.PI;
      board.position.set(cx, 3.35, z0 - 0.05);
      this.group.add(board);
    } else {
      // Front steps up to the door of a house.
      this.part(new THREE.BoxGeometry(1.6, 0.3, 0.8), 0xbdbdbd, at(w * 0.78), 0.15, z0 - 0.4, 0.02);
    }
  }

  // --------------------------------------------------------- lamps, cars ---

  private buildLamps(): void {
    const { roadFrom, roadTo } = TOWN;
    const at: Array<[number, number, number]> = [];
    for (let x = -40; x <= 60; x += 14) at.push([x, roadTo + 0.6, -1]);
    for (let x = -33; x <= 60; x += 14) at.push([x, roadFrom - 0.6, 1]);
    const glow = new THREE.MeshBasicMaterial({ color: 0xfff3b0, fog: false });
    for (const [x, z, face] of at) {
      this.lamps.push({ x, z, face });
      this.part(new THREE.CylinderGeometry(0.09, 0.12, 4.6, 8), 0x37474f, x, 2.3, z, 0.03);
      this.part(new THREE.BoxGeometry(0.1, 0.1, 1.1), 0x37474f, x, 4.55, z + face * 0.5, 0.02);
      this.part(new THREE.BoxGeometry(0.5, 0.22, 0.4), 0x263238, x, 4.45, z + face * 1.0, 0.03);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.28), glow);
      bulb.position.set(x, 4.32, z + face * 1.0);
      this.group.add(bulb);
    }
  }

  private buildCars(): void {
    const lane = TOWN.roadTo - 1.3;
    const near = TOWN.roadFrom + 1.3;
    for (const [x, z, color, turn] of [
      [-12, lane, CARS[0], 0],
      [4, lane, CARS[1], 0],
      [27, lane, CARS[2], 0],
      [-24, near, CARS[3], Math.PI],
      [15, near, CARS[5], Math.PI],
    ] as const) {
      const car = new THREE.Group();
      const add = (geo: THREE.BufferGeometry, c: number, px: number, py: number, pz: number, ink = 0.03) => {
        const m = new THREE.Mesh(geo, this.mat(c));
        m.position.set(px, py, pz);
        if (ink > 0) outline(m, ink);
        car.add(m);
        return m;
      };
      add(new THREE.BoxGeometry(3.8, 0.75, 1.8), color, 0, 0.75, 0);
      add(new THREE.BoxGeometry(2, 0.65, 1.6), 0xbfe9ff, -0.2, 1.45, 0);
      add(new THREE.BoxGeometry(2.1, 0.1, 1.65), color, -0.2, 1.8, 0, 0.02);
      add(new THREE.BoxGeometry(1.9, 0.12, 1.5), 0xf7fbff, -0.2, 1.9, 0, 0.015); // snow on the roof
      for (const [wx, wz] of [[-1.2, -0.9], [1.2, -0.9], [-1.2, 0.9], [1.2, 0.9]] as const) {
        const wheel = add(new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12), 0x212121, wx, 0.38, wz, 0.02);
        wheel.rotation.x = Math.PI / 2;
      }
      add(new THREE.BoxGeometry(0.08, 0.2, 0.4), 0xfff59d, 1.92, 0.85, -0.55, 0);
      add(new THREE.BoxGeometry(0.08, 0.2, 0.4), 0xfff59d, 1.92, 0.85, 0.55, 0);
      car.position.set(x, 0, z);
      car.rotation.y = turn;
      this.group.add(car);
    }
  }
}

/** Colour each vertex by how far it is from the factory: true colour near, the grass's horizon haze far off. */
function hazeColors(geo: THREE.BufferGeometry, color: THREE.Color, zOffset: number): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const out: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const rad = Math.hypot(pos.getX(i), pos.getZ(i) + zOffset);
    c.copy(color).lerp(HAZE, THREE.MathUtils.smoothstep(rad, 35, 140));
    out.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(out, 3));
}

/** Paint a building's front: storeys of windows, a door, maybe a shop window, and a cornice. */
function facade(w: number, h: number, floors: number, color: number, shop: boolean, r: () => number): THREE.CanvasTexture {
  const cw = 256;
  const ch = Math.min(512, Math.round((cw * h) / w));
  const sx = cw / w; // pixels per metre, across
  const sy = ch / h; // and up
  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const g = c.getContext("2d")!;
  const hex = (n: number) => `#${new THREE.Color(n).getHexString()}`;
  // y in metres from the ground → canvas y.
  const Y = (m: number) => ch - m * sy;
  const box = (x0: number, y0: number, x1: number, y1: number, fill: string) => {
    g.fillStyle = fill;
    g.fillRect(x0 * sx, Y(y1), (x1 - x0) * sx, (y1 - y0) * sy);
    g.strokeRect(x0 * sx, Y(y1), (x1 - x0) * sx, (y1 - y0) * sy);
  };
  g.fillStyle = hex(color);
  g.fillRect(0, 0, cw, ch);
  g.strokeStyle = "#1a1208";
  g.lineWidth = 3;

  const glass = (x0: number, y0: number, x1: number, y1: number) => {
    box(x0, y0, x1, y1, "#bfe9ff");
    // A shine across the glass.
    g.fillStyle = "rgba(255,255,255,0.55)";
    g.beginPath();
    g.moveTo((x0 + (x1 - x0) * 0.15) * sx, Y(y1));
    g.lineTo((x0 + (x1 - x0) * 0.4) * sx, Y(y1));
    g.lineTo((x0 + (x1 - x0) * 0.1) * sx, Y(y0));
    g.lineTo(x0 * sx, Y(y0));
    g.lineTo(x0 * sx, Y(y1 - (y1 - y0) * 0.2));
    g.fill();
  };

  // Ground floor: a door, and either a big shop window or a house window.
  const doorX = w * 0.78;
  box(doorX - 0.55, 0, doorX + 0.55, 2.3, "#6d4c41");
  g.fillStyle = "#ffd54f";
  g.beginPath();
  g.arc((doorX + 0.35) * sx, Y(1.15), 3, 0, Math.PI * 2);
  g.fill();
  if (shop) glass(0.5, 0.5, w * 0.62, 2.4);
  else glass(w * 0.2, 0.9, w * 0.2 + 1.2, 2.3);

  // Upper floors: evenly spaced windows, some with curtains.
  const across = Math.max(1, Math.floor(w / 2.3));
  for (let f = 1; f < floors; f++) {
    const y0 = f * 3.2 + 0.8;
    for (let k = 0; k < across; k++) {
      const x = ((k + 0.5) * w) / across;
      box(x - 0.6, y0 - 0.12, x + 0.6, y0 - 0.02, "#f5f5f5"); // sill
      glass(x - 0.5, y0, x + 0.5, y0 + 1.4);
      if (r() < 0.35) {
        g.fillStyle = r() < 0.5 ? "#ef9a9a" : "#fff59d";
        g.fillRect((x - 0.5) * sx + 2, Y(y0 + 1.4) + 2, 0.28 * sx, 1.4 * sy - 4);
        g.fillRect((x + 0.22) * sx - 2, Y(y0 + 1.4) + 2, 0.28 * sx, 1.4 * sy - 4);
      }
    }
  }
  // A darker cornice along the top.
  const dark = new THREE.Color(color).multiplyScalar(0.7).getHex();
  box(-0.1, h - 0.5, w + 0.1, h + 0.1, hex(dark));

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A small seeded random number generator, so the town is the same every time. */
function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t + 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
  };
}
