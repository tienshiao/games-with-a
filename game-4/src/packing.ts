import * as THREE from "three";
import { PACKING, ROOM } from "./config";
import type { Factory } from "./factory";
import { lumpyDome } from "./factory";
import { part, sign, toon } from "./toon";

// 5  PACK & SHIP. A belt runs across the room from butter & salt, from a box maker at
// its left end, along x, out through a shipping hatch in the right wall.
//
// An empty box comes out of the box maker and stops at PACKING.fillX. The
// worker shovels finished popcorn into it (see Game.pack). Once it holds
// PACKING.boxHolds, its flaps fold shut, it gets taped, and it rides out
// through the hatch; `on.shipped` runs as it disappears (and `on.closing` /
// `on.taped` as it shuts, for sound). The next empty box
// sets off so it parks just as the full one leaves.
//
// Boxes aren't solid: the belt's own collider keeps the worker off them.

const BELT_Y = 0.75; // top of the belt
const BOX_W = 1.3; // along the belt (x)
const BOX_D = 1.1; // across it (z)
const BOX_H = 0.85;
const OPEN = Math.PI + 0.5; // flaps folded out and hanging down a little
const HATCH_X = ROOM.halfX;
const CARDBOARD = 0xc8935a;

type Phase = "arriving" | "filling" | "closing" | "shipping";

export interface Carton {
  readonly obj: THREE.Group;
  /** Hinges: two short flaps (x ends), then two long ones (z sides). */
  flaps: THREE.Object3D[];
  fill: THREE.Mesh;
  tape: THREE.Object3D;
  phase: Phase;
  x: number;
  /** Seconds into the current phase. */
  t: number;
  /** Popcorn in the box, and popcorn still flying into it. */
  filled: number;
  inbound: number;
}

export class Packing {
  private group = new THREE.Group();
  private boxes: Carton[] = [];
  private pool: Carton[] = [];
  private label: THREE.Mesh;
  private beltTex: THREE.CanvasTexture;
  private strips: THREE.Object3D[] = [];
  private stripSwing = 0;

  constructor(
    scene: THREE.Scene,
    factory: Factory,
    private on: { shipped: () => void; closing: () => void; taped: () => void }
  ) {
    scene.add(this.group);
    this.label = sign("POPCORN PANIC", 0xc0392b, 0.95);
    this.beltTex = this.buildBelt(factory);
    this.buildBoxMaker(factory);
    this.buildHatch();
    this.buildSign();
    this.spawn();
  }

  /** The box parked at the fill spot, ready for popcorn, if there is one. */
  get parked(): Carton | null {
    return this.boxes.find((b) => b.phase === "filling") ?? null;
  }

  /** Room left in a box, counting popcorn already flying into it. */
  room(box: Carton): number {
    return PACKING.boxHolds - box.filled - box.inbound;
  }

  /** World position of a box's middle, on the floor. */
  spot(box: Carton): THREE.Vector3 {
    return new THREE.Vector3(box.x, 0, PACKING.z);
  }

  /** Somewhere inside a box's open top, for popcorn to fly to. */
  dropSpot(box: Carton): THREE.Vector3 {
    return new THREE.Vector3(
      box.x + (Math.random() - 0.5) * (BOX_W - 0.4),
      BELT_Y + BOX_H * 0.6,
      PACKING.z + (Math.random() - 0.5) * (BOX_D - 0.4)
    );
  }

  /** `n` popcorn are on their way into `box`. */
  expect(box: Carton, n: number): void {
    box.inbound += n;
  }

  /** One piece of popcorn landed in `box`. */
  land(box: Carton): void {
    box.inbound--;
    box.filled++;
    this.showFill(box);
    if (box.filled >= PACKING.boxHolds && box.phase === "filling") {
      box.phase = "closing";
      box.t = 0;
      this.on.closing();
    }
  }

  update(dt: number): void {
    let moving = false;
    for (const b of this.boxes) {
      b.t += dt;
      if (b.phase === "arriving") {
        b.x = Math.min(PACKING.fillX, b.x + PACKING.beltSpeed * dt);
        moving = true;
        if (b.x >= PACKING.fillX) {
          b.phase = "filling";
          b.t = 0;
        }
      } else if (b.phase === "closing") {
        this.fold(b, 1 - Math.min(1, b.t / PACKING.closeTime));
        if (b.t >= PACKING.closeTime) {
          b.tape.visible = true;
          this.on.taped();
          b.phase = "shipping";
          b.t = 0;
        }
      } else if (b.phase === "shipping") {
        b.x += PACKING.beltSpeed * dt;
        moving = true;
      }
      // Pop up a touch as it settles onto the belt, and as the tape goes on.
      const hop = b.phase === "shipping" ? Math.max(0, Math.sin(Math.min(1, b.t / 0.25) * Math.PI)) * 0.12 : 0;
      b.obj.position.set(b.x, BELT_Y + hop, PACKING.z);
    }

    // The next empty box sets off once the full one is far enough along that
    // it will be out the hatch just as the new one parks.
    const leaving = this.boxes.filter((b) => b.phase === "shipping");
    const waiting = this.boxes.some((b) => b.phase !== "shipping");
    const gone = HATCH_X + BOX_W / 2 + 0.1;
    const head = gone - PACKING.fillX - (PACKING.fillX - PACKING.fromX);
    if (!waiting && leaving.every((b) => b.x >= PACKING.fillX + head)) this.spawn();

    // Out through the hatch.
    this.boxes = this.boxes.filter((b) => {
      if (b.x < gone) return true;
      this.group.remove(b.obj);
      this.pool.push(b);
      this.on.shipped();
      return false;
    });

    // The belt crawls while anything rides it.
    if (moving) this.beltTex.offset.x -= (PACKING.beltSpeed * dt) / 0.5;

    // Rubber strips over the hatch swing in as a box pushes through.
    const pushing = this.boxes.some((b) => b.x > HATCH_X - BOX_W / 2 - 0.3);
    this.stripSwing += ((pushing ? 1.2 : 0) - this.stripSwing) * Math.min(1, 8 * dt);
    this.strips.forEach((s, i) => (s.rotation.z = this.stripSwing * (0.85 + (i % 2) * 0.2)));
  }

  // ------------------------------------------------------------- boxes ---

  private spawn(): void {
    const box = this.pool.pop() ?? this.makeCarton();
    box.phase = "arriving";
    box.x = PACKING.fromX;
    box.t = 0;
    box.filled = 0;
    box.inbound = 0;
    box.tape.visible = false;
    this.fold(box, 1);
    this.showFill(box);
    box.obj.position.set(box.x, BELT_Y, PACKING.z);
    this.group.add(box.obj);
    this.boxes.push(box);
  }

  /** 1 = flaps folded right out, 0 = shut. The short end flaps close first. */
  private fold(box: Carton, open: number): void {
    const shut = 1 - open;
    const ends = 1 - smooth(Math.min(1, shut / 0.55));
    const sides = 1 - smooth(Math.max(0, Math.min(1, (shut - 0.35) / 0.6)));
    const [px, nx, pz, nz] = box.flaps;
    px.rotation.z = -OPEN * ends;
    nx.rotation.z = OPEN * ends;
    pz.rotation.x = OPEN * sides;
    nz.rotation.x = -OPEN * sides;
  }

  private showFill(box: Carton): void {
    const f = Math.min(1, box.filled / PACKING.boxHolds);
    box.fill.visible = f > 0.001;
    // Rises to just over the rim when full.
    box.fill.scale.set(1.15, Math.max(0.02, (f * (BOX_H + 0.1)) / 0.5), 0.95);
  }

  /** A cardboard box, open-topped, with four flaps and a printed label. */
  private makeCarton(): Carton {
    const obj = new THREE.Group();
    const w = BOX_W, d = BOX_D, h = BOX_H, t = 0.06;
    const bottom = part(new THREE.BoxGeometry(w, t, d), CARDBOARD, 0.02);
    bottom.position.y = t / 2;
    obj.add(bottom);
    for (const [x, z, sx, sz] of [
      [0, -d / 2 + t / 2, w, t],
      [0, d / 2 - t / 2, w, t],
      [-w / 2 + t / 2, 0, t, d],
      [w / 2 - t / 2, 0, t, d],
    ] as const) {
      const side = part(new THREE.BoxGeometry(sx, h, sz), CARDBOARD, 0.02);
      side.position.set(x, h / 2, z);
      obj.add(side);
    }
    // A darker inside, so you can see it's a hole.
    const inside = new THREE.Mesh(new THREE.PlaneGeometry(w - t * 2, d - t * 2), toon(0x7a5230));
    inside.rotation.x = -Math.PI / 2;
    inside.position.y = t + 0.005;
    obj.add(inside);

    // Flaps hinge on the rim. Each lies flat across the top when shut.
    const flap = (sx: number, sz: number, hx: number, hz: number, y: number) => {
      const hinge = new THREE.Group();
      hinge.position.set(hx, y, hz);
      const m = part(new THREE.BoxGeometry(sx, 0.03, sz), 0xd4a068, 0.015);
      m.position.set(-Math.sign(hx) * (sx / 2), 0, -Math.sign(hz) * (sz / 2));
      hinge.add(m);
      obj.add(hinge);
      return hinge;
    };
    const flaps = [
      flap(w / 2 - 0.02, d - 0.04, w / 2, 0, h),
      flap(w / 2 - 0.02, d - 0.04, -w / 2, 0, h),
      flap(w - 0.04, d / 2 - 0.01, 0, d / 2, h + 0.03),
      flap(w - 0.04, d / 2 - 0.01, 0, -d / 2, h + 0.03),
    ];

    const fill = new THREE.Mesh(lumpyDome(0.5), toon(0xffd54f));
    fill.position.y = t;
    fill.castShadow = true;
    obj.add(fill);

    // Red tape over the seam once it's shut, down over both ends.
    const tape = new THREE.Group();
    const tapeMat = toon(0xd32f2f);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.02, 0.2), tapeMat);
    top.position.y = h + 0.06;
    tape.add(top);
    for (const s of [-1, 1]) {
      const end = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.35, 0.2), tapeMat);
      end.position.set(s * (w / 2 + 0.02), h - 0.12, 0);
      tape.add(end);
    }
    obj.add(tape);

    // The label on both long sides. Clones share the one canvas texture.
    for (const s of [-1, 1]) {
      const l = this.label.clone();
      l.position.set(0, h * 0.5, s * (d / 2 + 0.03));
      l.rotation.y = s < 0 ? Math.PI : 0;
      obj.add(l);
    }

    return { obj, flaps, fill, tape, phase: "arriving", x: 0, t: 0, filled: 0, inbound: 0 };
  }

  // ------------------------------------------------------------- build ---

  /** The belt, its rails and legs, from the box maker to the right wall. */
  private buildBelt(factory: Factory): THREE.CanvasTexture {
    const x0 = PACKING.fromX - 0.6;
    const x1 = HATCH_X;
    const len = x1 - x0;
    const cx = (x0 + x1) / 2;
    const z = PACKING.z;
    const width = 1.5;

    // Dark rubber with ribs, scrolled along to make the belt run.
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 16;
    const g = c.getContext("2d")!;
    g.fillStyle = "#37474f";
    g.fillRect(0, 0, 64, 16);
    g.fillStyle = "#263238";
    g.fillRect(0, 0, 14, 16);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(len / 0.5, 1);
    tex.magFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = toon(0xffffff).clone();
    mat.map = tex;
    const belt = new THREE.Mesh(new THREE.BoxGeometry(len, 0.15, width), mat);
    belt.position.set(cx, BELT_Y - 0.075, z);
    belt.receiveShadow = true;
    this.group.add(belt);

    for (const s of [-1, 1]) {
      const rail = part(new THREE.BoxGeometry(len, 0.18, 0.1), 0xffb300, 0.03);
      rail.position.set(cx, BELT_Y, z + s * (width / 2 + 0.05));
      this.group.add(rail);
    }
    for (let x = x0 + 0.8; x < x1; x += 2.4) {
      for (const s of [-1, 1]) {
        const leg = part(new THREE.BoxGeometry(0.14, BELT_Y - 0.15, 0.14), 0x546e7a, 0.03);
        leg.position.set(x, (BELT_Y - 0.15) / 2, z + s * (width / 2 - 0.05));
        this.group.add(leg);
      }
    }
    factory.colliders.add(cx, z, len, BELT_Y + 0.1, width + 0.2);
    return tex;
  }

  /** A big crate-like machine at the belt's start that boxes come out of. */
  private buildBoxMaker(factory: Factory): void {
    const x = PACKING.fromX;
    const z = PACKING.z;
    const sx = 1.8, sy = 2.3, sz = 2;
    const body = part(new THREE.BoxGeometry(sx, sy, sz), 0x6d8b74, 0.05);
    body.position.set(x - 0.1, sy / 2, z);
    this.group.add(body);
    factory.colliders.add(x - 0.1, z, sx, sy, sz);
    factory.cameraBlockers.push(body);
    // The doorway the boxes come out of.
    const mouth = new THREE.Mesh(new THREE.PlaneGeometry(BOX_D + 0.25, BOX_H + 0.25), new THREE.MeshBasicMaterial({ color: 0x120c06 }));
    mouth.rotation.y = Math.PI / 2;
    mouth.position.set(x - 0.1 + sx / 2 + 0.01, BELT_Y + (BOX_H + 0.25) / 2, z);
    this.group.add(mouth);
    // A stack of flat cardboard on top, waiting to be folded.
    for (let i = 0; i < 5; i++) {
      const sheet = part(new THREE.BoxGeometry(1.5, 0.06, 1.6), i % 2 ? 0xd4a068 : CARDBOARD, 0.015);
      sheet.position.set(x - 0.1 + (Math.random() - 0.5) * 0.12, sy + 0.04 + i * 0.07, z + (Math.random() - 0.5) * 0.12);
      sheet.rotation.y = (Math.random() - 0.5) * 0.15;
      this.group.add(sheet);
    }
    const s = sign("BOX MAKER", 0x6d8b74, 1.7);
    s.position.set(x - 0.1, sy - 0.45, z - sz / 2 - 0.02);
    s.rotation.y = Math.PI;
    this.group.add(s);
  }

  /** A hole in the right wall with rubber strips hanging over it. */
  private buildHatch(): void {
    const z = PACKING.z;
    const w = 1.8, h = 1.35;
    const face = HATCH_X - 0.02;
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0x120c06 }));
    hole.rotation.y = -Math.PI / 2;
    hole.position.set(face, BELT_Y + h / 2 - 0.05, z);
    this.group.add(hole);
    // Hazard-yellow frame.
    const frame = (y: number, zz: number, sy: number, sz: number) => {
      const b = part(new THREE.BoxGeometry(0.16, sy, sz), 0xffcc00, 0.03);
      b.position.set(face - 0.06, y, zz);
      this.group.add(b);
    };
    const top = BELT_Y + h - 0.05;
    frame(top + 0.1, z, 0.2, w + 0.4);
    frame((BELT_Y + top) / 2 - 0.05, z - w / 2 - 0.1, top - BELT_Y + 0.3, 0.2);
    frame((BELT_Y + top) / 2 - 0.05, z + w / 2 + 0.1, top - BELT_Y + 0.3, 0.2);
    // Strips hinge along the top and swing into the wall as boxes push through.
    const n = 6;
    for (let i = 0; i < n; i++) {
      const hinge = new THREE.Group();
      hinge.position.set(face - 0.12, top, z - w / 2 + (i + 0.5) * (w / n));
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.03, h - 0.1, w / n - 0.03), toon(0x455a64));
      strip.position.y = -(h - 0.1) / 2;
      hinge.add(strip);
      this.group.add(hinge);
      this.strips.push(hinge);
    }
    const s = sign("SHIPPING", 0x1565c0, 2.4);
    s.position.set(face - 0.02, top + 0.75, z);
    s.rotation.y = -Math.PI / 2;
    this.group.add(s);
  }

  /** The station name, on posts behind the fill spot, facing the worker. */
  private buildSign(): void {
    const x = PACKING.fillX;
    const z = PACKING.z + 1.15;
    for (const dx of [-1.7, 1.7]) {
      const post = part(new THREE.BoxGeometry(0.15, 3.9, 0.15), 0x6d4c41, 0.02);
      post.position.set(x + dx, 3.9 / 2, z);
      this.group.add(post);
    }
    const s = sign(PACKING.label, PACKING.color, 3.8);
    s.position.set(x, 3.6, z - 0.1);
    s.rotation.y = Math.PI;
    this.group.add(s);
  }
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}
