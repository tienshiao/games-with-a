import * as THREE from "three";
import { FIELD, ROOM } from "./config";
import { INK, part, sign, toon } from "./toon";

// Outside the factory's left wall: a fenced corn field under a blue sky. Each
// stalk carries one cob; pick it and a new one grows back a while later. The
// worker brushes through the corn (stalks lean out of the way) rather than
// bumping into it.
//
// There are a couple of hundred stalks, so every part of them (stalk, leaves,
// tassel, cob, husk, and the ink outlines) is one instanced mesh — a handful
// of draw calls for the whole field, which keeps the iPad happy.

const WALL_X = -ROOM.halfX - 1; // outside face of the factory's left wall

const STALK_H = 2.4;
const COB_Y = 1.25;
const LEAVES = 4;

interface Stalk {
  x: number;
  z: number;
  yaw: number;
  size: number;
  /** 0 = no cob, 1 = ripe. */
  grow: number;
  /** Seconds until a picked stalk starts growing a new cob. */
  wait: number;
  /** Lean (radians, toward +x / +z) and how fast it's changing. */
  lx: number;
  lz: number;
  vx: number;
  vz: number;
  dirty: boolean;
}

export class Field {
  readonly group = new THREE.Group();
  private stalks: Stalk[] = [];

  private stalkMesh: THREE.InstancedMesh;
  private leafMesh: THREE.InstancedMesh;
  private tasselMesh: THREE.InstancedMesh;
  private cobMesh: THREE.InstancedMesh;

  private leafLocal: THREE.Matrix4[] = [];
  private tasselLocal = new THREE.Matrix4().makeTranslation(0, STALK_H, 0);
  private cobLocal = new THREE.Matrix4()
    .makeTranslation(0.1, COB_Y, 0)
    .multiply(new THREE.Matrix4().makeRotationZ(-0.45));

  private m = new THREE.Matrix4();
  private m2 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private axis = new THREE.Vector3();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.buildLand();
    this.buildFence();

    // Plant the rows. Rows sit at odd z (…, -3, -1, 1, 3, …) so the aisle at
    // z = 0 lines up with the door.
    for (let z = -ROOM.halfZ + FIELD.rowGap / 2 + 1; z <= ROOM.halfZ - 1; z += FIELD.rowGap) {
      for (let x = FIELD.cornFromX; x >= FIELD.cornToX; x -= FIELD.stalkGap) {
        this.stalks.push({
          x: x + (Math.random() - 0.5) * 0.25,
          z: z + (Math.random() - 0.5) * 0.25,
          yaw: Math.random() * Math.PI * 2,
          size: 0.85 + Math.random() * 0.3,
          grow: 1,
          wait: 0,
          lx: 0,
          lz: 0,
          vx: 0,
          vz: 0,
          dirty: true,
        });
      }
    }
    const n = this.stalks.length;

    // Stalk: a thin tapering pole, base on the ground.
    const stalkGeo = new THREE.CylinderGeometry(0.045, 0.07, STALK_H, 6);
    stalkGeo.translate(0, STALK_H / 2, 0);
    this.stalkMesh = this.instanced(stalkGeo, toon(0x6aa84f), n, 0.025);

    // Leaves: long drooping blades sticking out from the stalk.
    const leafGeo = new THREE.PlaneGeometry(1, 0.2, 6, 1);
    leafGeo.rotateX(-Math.PI / 2);
    leafGeo.translate(0.5, 0, 0);
    const lp = leafGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < lp.count; i++) {
      const x = lp.getX(i);
      lp.setY(i, 0.45 * x - 0.6 * x * x);
      lp.setZ(i, lp.getZ(i) * (1 - x * 0.85));
    }
    leafGeo.computeVertexNormals();
    const leafMat = toon(0x4f9a3a).clone();
    leafMat.side = THREE.DoubleSide;
    this.leafMesh = this.instanced(leafGeo, leafMat, n * LEAVES, 0);
    for (let k = 0; k < LEAVES; k++) {
      this.leafLocal.push(
        new THREE.Matrix4()
          .makeTranslation(0, 0.55 + k * 0.42, 0)
          .multiply(new THREE.Matrix4().makeRotationY(k * 2.4 + 0.6))
      );
    }

    // Tassel on top.
    const tasselGeo = new THREE.ConeGeometry(0.1, 0.5, 5);
    tasselGeo.translate(0, 0.2, 0);
    this.tasselMesh = this.instanced(tasselGeo, toon(0xf0d98a), n, 0.015);

    // Cob and its husk share one set of matrices.
    const geos = cobGeometries();
    this.cobMesh = this.instanced(geos.cob, toon(0xffd54f), n, 0.025);
    const husk = new THREE.InstancedMesh(geos.husk, toon(0x9ccc65), n);
    husk.instanceMatrix = this.cobMesh.instanceMatrix;
    husk.castShadow = true;
    husk.frustumCulled = false;
    this.group.add(husk);

    this.refresh(true);
  }

  /** The ripe stalk whose cob is nearest `at` (within `reach`, along the ground), or -1. */
  nearestRipe(at: THREE.Vector3, reach: number): number {
    let best = -1;
    let bestD = reach * reach;
    for (let i = 0; i < this.stalks.length; i++) {
      const s = this.stalks[i];
      if (s.grow < 1) continue;
      const dx = s.x - at.x;
      const dz = s.z - at.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /** Pick stalk `i`'s cob. Returns where the cob was, so it can fly to the basket. */
  pick(i: number): THREE.Vector3 {
    const s = this.stalks[i];
    const at = new THREE.Vector3().setFromMatrixPosition(this.baseMatrix(s, this.m).multiply(this.cobLocal));
    s.grow = 0;
    s.wait = FIELD.regrowDelay;
    // The stalk shakes from the tug.
    s.vx += (Math.random() - 0.5) * 3;
    s.vz += (Math.random() - 0.5) * 3;
    s.dirty = true;
    return at;
  }

  /** Regrow picked cobs, and let stalks lean away from the worker walking through. */
  update(dt: number, walker: THREE.Vector3): void {
    const push = 0.9;
    for (const s of this.stalks) {
      if (s.grow < 1) {
        if (s.wait > 0) s.wait -= dt;
        else s.grow = Math.min(1, s.grow + dt / FIELD.growTime);
        s.dirty = true;
      }
      // Springy lean toward a target that points away from the worker.
      let tx = 0;
      let tz = 0;
      const dx = s.x - walker.x;
      const dz = s.z - walker.z;
      const d = Math.hypot(dx, dz);
      if (d < push && d > 1e-3) {
        const k = ((push - d) / push) * 0.6;
        tx = (dx / d) * k;
        tz = (dz / d) * k;
      }
      if (tx !== 0 || tz !== 0 || Math.abs(s.lx) + Math.abs(s.lz) + Math.abs(s.vx) + Math.abs(s.vz) > 1e-3) {
        s.vx += ((tx - s.lx) * 60 - s.vx * 7) * dt;
        s.vz += ((tz - s.lz) * 60 - s.vz * 7) * dt;
        s.lx += s.vx * dt;
        s.lz += s.vz * dt;
        s.dirty = true;
      } else if (s.lx !== 0 || s.lz !== 0) {
        s.lx = s.lz = s.vx = s.vz = 0;
        s.dirty = true;
      }
    }
    this.refresh(false);
  }

  // ------------------------------------------------------------ internals ---

  private instanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    count: number,
    ink: number
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // Stalks lean and cobs regrow, so the bounds keep changing; the whole field
    // is a few draw calls either way, so just always draw it.
    mesh.frustumCulled = false;
    this.group.add(mesh);
    if (ink > 0) {
      // Same inverted-hull outline as toon.outline(), sharing the matrices.
      geo.computeBoundingBox();
      const size = geo.boundingBox!.getSize(new THREE.Vector3());
      const hullGeo = geo.clone();
      hullGeo.scale((size.x + ink * 2) / size.x, (size.y + ink * 2) / size.y, (size.z + ink * 2) / size.z);
      const hull = new THREE.InstancedMesh(hullGeo, INK, count);
      hull.instanceMatrix = mesh.instanceMatrix;
      hull.frustumCulled = false;
      this.group.add(hull);
    }
    return mesh;
  }

  /** A stalk's frame: planted at (x, z), leaning, turned, sized. */
  private baseMatrix(s: Stalk, out: THREE.Matrix4): THREE.Matrix4 {
    const lean = Math.hypot(s.lx, s.lz);
    if (lean > 1e-5) {
      this.axis.set(s.lz / lean, 0, -s.lx / lean);
      this.q.setFromAxisAngle(this.axis, lean);
    } else {
      this.q.identity();
    }
    this.q.multiply(new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, s.yaw));
    this.v.set(s.x, 0, s.z);
    this.s.setScalar(s.size);
    return out.compose(this.v, this.q, this.s);
  }

  private refresh(all: boolean): void {
    let changed = false;
    for (let i = 0; i < this.stalks.length; i++) {
      const s = this.stalks[i];
      if (!all && !s.dirty) continue;
      s.dirty = false;
      changed = true;
      const base = this.baseMatrix(s, this.m);
      this.stalkMesh.setMatrixAt(i, base);
      for (let k = 0; k < LEAVES; k++) {
        this.leafMesh.setMatrixAt(i * LEAVES + k, this.m2.multiplyMatrices(base, this.leafLocal[k]));
      }
      this.tasselMesh.setMatrixAt(i, this.m2.multiplyMatrices(base, this.tasselLocal));
      const g = Math.max(0.0001, s.grow);
      this.m2.multiplyMatrices(base, this.cobLocal).scale(this.s.setScalar(g));
      this.cobMesh.setMatrixAt(i, this.m2);
    }
    if (!changed) return;
    for (const mesh of [this.stalkMesh, this.leafMesh, this.tasselMesh, this.cobMesh]) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Sky, grass, tilled soil, distant hills and trees, and a sign by the door. */
  private buildLand(): void {
    // Sky dome: deep blue overhead fading to a pale horizon. Unaffected by fog
    // so it stays bright; the fog colour outdoors matches the horizon.
    const skyGeo = new THREE.SphereGeometry(150, 24, 12);
    const top = new THREE.Color(0x4fb3f6);
    const horizon = new THREE.Color(0xd6f0ff);
    const colors: number[] = [];
    const sp = skyGeo.attributes.position as THREE.BufferAttribute;
    const c = new THREE.Color();
    for (let i = 0; i < sp.count; i++) {
      const h = Math.max(0, sp.getY(i) / 150);
      c.copy(horizon).lerp(top, Math.pow(h, 0.6));
      colors.push(c.r, c.g, c.b);
    }
    skyGeo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    const sky = new THREE.Mesh(
      skyGeo,
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    sky.renderOrder = -1;
    this.group.add(sky);

    // Grass everywhere, just under the factory floor: a big disc that fades
    // from green to the pale horizon toward its rim, so it melts into the
    // sky. Like the hills it skips fog and is painted hazy instead, because
    // seen from indoors (through the door or the windows) the fog is the
    // factory's dark brown, which would make a dark band along the horizon.
    const grassGeo = new THREE.RingGeometry(0, 150, 64, 12);
    const green = new THREE.Color(0x8bc34a);
    const haze = green.clone().lerp(horizon, 0.85);
    const gp = grassGeo.attributes.position as THREE.BufferAttribute;
    const grassColors: number[] = [];
    for (let i = 0; i < gp.count; i++) {
      const r = Math.hypot(gp.getX(i), gp.getY(i));
      const t = THREE.MathUtils.smoothstep(r, 35, 140);
      c.copy(green).lerp(haze, t);
      grassColors.push(c.r, c.g, c.b);
    }
    grassGeo.setAttribute("color", new THREE.Float32BufferAttribute(grassColors, 3));
    const grassMat = toon(0xffffff).clone();
    grassMat.vertexColors = true;
    grassMat.fog = false;
    const grass = new THREE.Mesh(grassGeo, grassMat);
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.02;
    grass.receiveShadow = true;
    this.group.add(grass);

    // Tilled soil under the corn, a darker ridge under each row.
    const rows = Math.round((ROOM.halfZ * 2) / FIELD.rowGap);
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 16;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#a47a4c";
    g.fillRect(0, 0, 8, 16);
    g.fillStyle = "#7d5a35";
    g.fillRect(0, 5, 8, 6);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, rows);
    tex.offset.y = 0.5; // ridges under the rows (odd z), not the aisles
    tex.magFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    const soilMat = toon(0xffffff).clone();
    soilMat.map = tex;
    const soilFrom = FIELD.cornFromX + 1.2;
    const soilTo = FIELD.cornToX - 1.2;
    const soil = new THREE.Mesh(new THREE.PlaneGeometry(soilFrom - soilTo, ROOM.halfZ * 2), soilMat);
    soil.rotation.x = -Math.PI / 2;
    soil.position.set((soilFrom + soilTo) / 2, 0.005, 0);
    soil.receiveShadow = true;
    this.group.add(soil);

    // Rolling hills on the horizon, all kept off the street's line (it runs
    // along x past the factory's front; see TOWN) so the road fades into the
    // haze instead of running into a hill. They're seen through the door from inside
    // too, where the fog is the factory's warm brown, so they skip fog and are
    // painted already hazy instead.
    const hillMat = toon(0x7cb342).clone();
    hillMat.color.lerp(horizon, 0.35);
    hillMat.fog = false;
    for (const [x, z, r, sy] of [
      [-95, -30, 30, 0.35],
      [-118, -24, 38, 0.3],
      [-70, 60, 28, 0.3],
      [-60, -70, 32, 0.28],
      [20, -75, 40, 0.25],
      [30, 75, 36, 0.25],
      [95, -28, 40, 0.3],
    ] as const) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), hillMat);
      hill.scale.y = sy;
      hill.position.set(x, -0.5, z);
      this.group.add(hill);
    }

    // A few round trees beyond the fence — far enough out (more than the
    // camera's 6 m reach) that the camera never ends up inside one.
    for (const [x, z, s] of [
      [-56, -18, 1.2],
      [-57, -6, 1],
      [-56, 8, 1.3],
      [-60, 31, 1.1],
      [-40, -23, 1],
      [-34, 31, 1.2],
      [-48, 30, 0.9],
    ] as const) {
      const trunk = part(new THREE.CylinderGeometry(0.25 * s, 0.35 * s, 2 * s, 8), 0x795548, 0.04);
      trunk.position.set(x, s, z);
      const crown = part(new THREE.SphereGeometry(1.7 * s, 12, 10), 0x558b2f, 0.06);
      crown.position.set(x, 2.8 * s, z);
      this.group.add(trunk, crown);
    }

    // Signpost by the door.
    const post = part(new THREE.BoxGeometry(0.18, 3, 0.18), 0x8d6e63, 0.03);
    post.position.set(WALL_X - 2, 1.5, -3);
    const board = sign("CORN FIELD", 0x689f38, 3);
    board.position.set(WALL_X - 2, 2.9, -3);
    board.rotation.y = Math.PI / 2;
    const back = board.clone();
    back.rotation.y = -Math.PI / 2;
    back.position.x -= 0.02;
    this.group.add(post, board, back);
  }

  /** A post-and-rail fence round the field, at the edge of where the worker can walk. */
  private buildFence(): void {
    const posts: Array<[number, number]> = [];
    const z0 = -ROOM.halfZ;
    const z1 = ROOM.halfZ;
    for (let x = WALL_X; x >= FIELD.minX; x -= 2) posts.push([x, z0], [x, z1]);
    for (let z = z0 + 2; z < z1; z += 2) posts.push([FIELD.minX, z]);
    const postMesh = this.instanced(new THREE.BoxGeometry(0.2, 1.4, 0.2), toon(0xefe6d2), posts.length, 0.03);
    posts.forEach(([x, z], i) => postMesh.setMatrixAt(i, this.m.makeTranslation(x, 0.7, z)));

    const rail = (x: number, z: number, sx: number, sz: number) => {
      for (const y of [0.55, 1.1]) {
        const r = part(new THREE.BoxGeometry(sx, 0.12, sz), 0xefe6d2, 0.025);
        r.position.set(x, y, z);
        this.group.add(r);
      }
    };
    const len = WALL_X - FIELD.minX;
    rail(WALL_X - len / 2, z0, len, 0.08);
    rail(WALL_X - len / 2, z1, len, 0.08);
    rail(FIELD.minX, 0, 0.08, z1 - z0);
  }
}

/** Cob and husk shapes, standing up along local y. */
function cobGeometries(): { cob: THREE.BufferGeometry; husk: THREE.BufferGeometry } {
  const cob = new THREE.CapsuleGeometry(0.085, 0.3, 4, 8);
  const husk = new THREE.ConeGeometry(0.115, 0.34, 7);
  husk.rotateX(Math.PI); // point down, wrapping the bottom of the cob
  husk.translate(0, -0.1, 0);
  return { cob, husk };
}

/** One loose cob (for the basket and for flying), standing up along local y. */
export function cobObject(): THREE.Object3D {
  const geos = cobGeometries();
  const g = new THREE.Group();
  g.add(part(geos.cob, 0xffd54f, 0.025), part(geos.husk, 0x9ccc65, 0));
  return g;
}

/**
 * Cobs flying in a hop from one spot to another: picked into the basket, or
 * loaded into the husker. The target can be a moving object (the worker's
 * basket), which the cob follows.
 */
export class CobFlights {
  private live: Array<{
    obj: THREE.Object3D;
    from: THREE.Vector3;
    to: THREE.Vector3 | THREE.Object3D;
    t: number;
    delay: number;
    duration: number;
    hop: number;
    arrive: () => void;
  }> = [];
  private pool: THREE.Object3D[] = [];
  private end = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {}

  launch(
    from: THREE.Vector3,
    to: THREE.Vector3 | THREE.Object3D,
    opts: { hop: number; duration: number; delay?: number },
    arrive: () => void
  ): void {
    const obj = this.pool.pop() ?? cobObject();
    obj.visible = false;
    this.scene.add(obj);
    this.live.push({ obj, from: from.clone(), to, t: 0, delay: opts.delay ?? 0, hop: opts.hop, duration: opts.duration, arrive });
  }

  update(dt: number): void {
    this.live = this.live.filter((f) => {
      if (f.delay > 0) {
        f.delay -= dt;
        return true;
      }
      f.t += dt / f.duration;
      if (f.t >= 1) {
        this.scene.remove(f.obj);
        this.pool.push(f.obj);
        f.arrive();
        return false;
      }
      if (f.to instanceof THREE.Object3D) f.to.getWorldPosition(this.end);
      else this.end.copy(f.to);
      f.obj.visible = true;
      f.obj.position.lerpVectors(f.from, this.end, f.t);
      f.obj.position.y += Math.sin(f.t * Math.PI) * f.hop;
      f.obj.rotation.set(f.t * 6, 0, f.t * 4);
      return true;
    });
  }
}
