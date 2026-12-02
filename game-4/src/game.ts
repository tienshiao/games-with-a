import * as THREE from "three";
import type { Sound } from "./audio";
import { CAMERA, COBS, DOOR, FIELD, KERNELS, PACKING, PLAYER, PUMP, ROOM, SHOVEL } from "./config";
import { clamp } from "./collision";
import { Factory } from "./factory";
import { CobFlights, Field } from "./field";
import { Hud } from "./hud";
import { Input } from "./input";
import { Kernels } from "./kernels";
import { Packing } from "./packing";
import { Player } from "./player";
import { Puffs } from "./puffs";
import { Town } from "./town";

// Ties it together: reads input, walks the worker, runs picking, loading, the
// shovel and the pump, moves corn through the machines, and places the camera.
//
// The corn supply: cobs picked in the field ride in the worker's basket, get
// dropped in the intake crate, and the husker turns each one into
// COBS.kernelsEach kernels for the (jammed) cleaner to pour onto the floor.
// No cobs, no kernels.
//
// At the other end, finished popcorn piles up on the butter & salt tray.
// Scoop it with the shovel and PACK it into the box waiting on the shipping
// belt; every full box that goes out earns PACKING.boxValue.

const INDOOR_FOG = new THREE.Color(0x2a1d14);
const OUTDOOR_FOG = new THREE.Color(0xd6f0ff);
const SUN_OFFSET = new THREE.Vector3(-8, 16, 10);

type Action = "PUMP" | "LOAD" | "PICK" | "PACK" | "TOSS" | "SCOOP";

const BUTTERED = new THREE.Color(0xffd54f);

export class Game {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.1, 200);
  readonly factory: Factory;
  readonly player = new Player();
  readonly kernels: Kernels;
  readonly puffs: Puffs;
  readonly field: Field;
  readonly packing: Packing;
  readonly town: Town;
  private flights: CobFlights;
  private sun: THREE.DirectionalLight;

  /** Camera orbit: yaw 0 looks toward +z; pitch is how high above the worker. */
  yaw = Math.PI;
  pitch = CAMERA.startPitch;
  private camDist: number = CAMERA.distance;

  private spillCarry = 0;
  private popQueue = 0;
  private popTimer = 0;
  /** Popcorn waiting in the bin, and finished at butter & salt. */
  bin = 0;
  finished = 0;
  /** Cobs in the basket (counting ones still flying into it), and how many of those are still flying. */
  cobs = 0;
  private cobsInbound = 0;
  /** Cobs in the intake crate waiting for the husker. */
  huskQueue = 0;
  private huskTimer = 0;
  /** Kernels that have reached the cleaner and are waiting to pour out. */
  stock: number = COBS.startingKernels;
  /** Buttered popcorn on the shovel. */
  popcorn = 0;
  /** Money earned, and boxes shipped. */
  money = 0;
  shipped = 0;

  private pumpDown = 0;
  private pumpBottomed = false;
  private actionWas = false;
  private ray = new THREE.Raycaster();

  constructor(
    private input: Input,
    private hud: Hud,
    private sound: Sound
  ) {
    this.scene.background = new THREE.Color(0x2a1d14);
    this.scene.fog = new THREE.Fog(INDOOR_FOG.getHex(), 30, 60);

    const sky = new THREE.HemisphereLight(0xfff4d6, 0x6b4a2f, 1.4);
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-8, 16, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    // The shadow box follows the worker (see followSun), so it only needs to
    // cover what's around them.
    sc.left = -28;
    sc.right = 28;
    sc.top = 20;
    sc.bottom = -20;
    sc.near = 1;
    sc.far = 50;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sky, sun, sun.target);
    this.sun = sun;

    this.factory = new Factory(this.scene);
    this.kernels = new Kernels(this.scene, this.factory.colliders);
    this.puffs = new Puffs(this.scene);
    this.field = new Field(this.scene);
    this.flights = new CobFlights(this.scene);
    this.town = new Town(this.scene);
    this.kernels.sinks.push({ box: this.factory.hopper, onKernel: () => this.popQueue++ });
    this.packing = new Packing(this.scene, this.factory, {
      shipped: () => {
        this.shipped++;
        this.money += PACKING.boxValue;
        this.hud.earned(PACKING.boxValue);
        this.sound.play("cash");
      },
      closing: () => this.sound.play("close"),
      taped: () => this.sound.play("tape"),
    });

    this.player.pos.set(-2, 0, 5);
    this.scene.add(this.player.root);
  }

  update(dt: number): void {
    const input = this.input;
    input.update();

    // Look.
    const look = input.takeLook();
    this.yaw -= look.x;
    this.pitch = clamp(this.pitch + look.y, CAMERA.minPitch, CAMERA.maxPitch);

    // Walk, relative to where the camera faces.
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const wish = fwd.multiplyScalar(input.move.y).addScaledVector(right, input.move.x);
    if (wish.lengthSq() > 1) wish.normalize();

    // What the action button does depends on where the worker is:
    // pump handle > intake crate (with cobs) > pack (popcorn on the shovel) >
    // the butter & salt tray (empty shovel) > ripe corn (empty shovel) > shovel.
    const f = this.factory;
    const p = this.player;
    const shovelEmpty = this.kernels.carriedCount === 0 && this.popcorn === 0;
    const atPump = shovelEmpty && p.pos.distanceTo(f.pumpStand) < PUMP.reach;
    const atIntake = this.cobs - this.cobsInbound > 0 && flatDistance(p.pos, f.intakeCenter) < COBS.loadReach;
    const pickAt = p.pos.clone().addScaledVector(p.forward, 0.7);
    const ripe = shovelEmpty && this.cobs < COBS.carry ? this.field.nearestRipe(pickAt, FIELD.pickReach) : -1;
    const atTray = shovelEmpty && this.finished > 0 && this.facingTray();
    const action: Action = atPump
      ? "PUMP"
      : atIntake
        ? "LOAD"
        : this.popcorn > 0
          ? "PACK"
          : ripe >= 0 && !atTray
            ? "PICK"
            : shovelEmpty
              ? "SCOOP"
              : "TOSS";
    const pumping = atPump && input.action;
    this.updatePump(dt, pumping);
    if (pumping) {
      // Step up to the handle and stay put while working it.
      wish.multiplyScalar(0);
      const stand = this.factory.pumpStand;
      this.player.pos.x += (stand.x - this.player.pos.x) * Math.min(1, 10 * dt);
      this.player.pos.z += (stand.z - this.player.pos.z) * Math.min(1, 10 * dt);
    }
    this.player.update(dt, wish, this.factory.colliders, pumping ? this.factory.pumpGrip : undefined);

    // Each press picks, loads, scoops or tosses.
    const pressed = input.action && !this.actionWas;
    this.actionWas = input.action;
    if (pressed) {
      if (action === "LOAD") this.loadCobs();
      else if (action === "PICK") this.pickCob(ripe);
      else if (action === "PACK") this.pack();
      else if (action === "SCOOP" && atTray) this.scoopPopcorn();
      else if (action === "SCOOP" || action === "TOSS") this.useShovel();
    }

    this.player.root.updateMatrixWorld(true);
    this.kernels.placeCarried(this.player.blade.matrixWorld);

    // Corn on the move: flying cobs, the door, the field, the husker.
    this.flights.update(dt);
    p.setCobs(this.cobs - this.cobsInbound);
    f.updateDoor(dt, p.pos);
    this.field.update(dt, p.pos);
    f.setIntakeCobs(this.huskQueue);
    f.huskerBusy(this.huskQueue > 0);
    if (this.huskQueue > 0) {
      this.huskTimer += dt;
      if (this.huskTimer >= COBS.huskTime) {
        this.huskTimer = 0;
        this.huskQueue--;
        this.sound.play("husk");
        f.sendKernels(() => (this.stock += COBS.kernelsEach));
      }
    } else {
      this.huskTimer = 0;
    }

    // The jam: whatever kernels reach the cleaner pour out onto the floor.
    if (this.stock > 0) this.spillCarry += KERNELS.spillRate * dt;
    else this.spillCarry = 0;
    while (this.spillCarry >= 1 && this.stock > 0) {
      this.spillCarry -= 1;
      if (this.kernels.full) {
        this.spillCarry = 0;
        break;
      }
      this.stock--;
      this.kernels.spawn(
        f.spillFrom.x + (Math.random() - 0.5) * 0.3,
        f.spillFrom.y,
        f.spillFrom.z,
        f.spillDir.x * 3 + (Math.random() - 0.5) * 1.5,
        f.spillDir.y * 3 + Math.random(),
        f.spillDir.z * 3 + Math.random() * 1.5
      );
    }
    this.kernels.update(dt, { pos: this.player.pos, vel: this.player.vel, radius: PLAYER.radius * 0.8 });

    // The popper pops what went in its hopper and throws it into the bin.
    if (this.popQueue > 0) {
      f.popperBusy(0.5);
      this.popTimer -= dt;
      while (this.popQueue > 0 && this.popTimer <= 0) {
        this.popQueue--;
        this.popTimer += 0.05;
        const land = f.binCenter.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.8, (Math.random() - 0.5) * 1.4));
        this.puffs.arc(f.popperChute, land, 1.2, 0.7, () => this.bin++);
        this.sound.play("pop", { pitch: 0.85 + Math.random() * 0.4 });
      }
    } else {
      this.popTimer = 0;
    }
    this.puffs.update(dt);
    this.packing.update(dt);
    this.town.update(dt);
    p.setPopcorn(this.popcorn / PACKING.scoop);
    this.hud.setMoney(this.money, this.shipped);
    f.setFill(Math.min(1, this.bin / 80), Math.min(1, this.finished / 150));
    f.update(dt);

    this.hud.update(action);
    this.placeCamera(dt);
    this.followSun();
    this.blendFog();
  }

  private pickCob(i: number): void {
    const from = this.field.pick(i);
    this.player.play("pick");
    this.sound.play("pick");
    this.cobs++;
    this.cobsInbound++;
    this.flights.launch(from, this.player.basketMouth, { hop: 0.8, duration: 0.4 }, () => this.cobsInbound--);
  }

  /** Tip every cob in the basket into the intake crate, one after another. */
  private loadCobs(): void {
    const n = this.cobs - this.cobsInbound;
    const from = this.player.basketMouth.getWorldPosition(new THREE.Vector3());
    const to = this.factory.intakeMouth;
    this.player.play("toss");
    for (let i = 0; i < n; i++) {
      const spot = to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0, (Math.random() - 0.5) * 0.8));
      this.flights.launch(from, spot, { hop: 1.2, duration: 0.5, delay: i * 0.12 }, () => {
        this.huskQueue++;
        this.sound.play("thunk", { pitch: 0.9 + Math.random() * 0.2 });
      });
    }
    this.cobs -= n;
  }

  /** Is the spot just in front of the worker over the butter & salt tray? */
  private facingTray(): boolean {
    const at = this.player.pos.clone().addScaledVector(this.player.forward, 0.9);
    const c = this.factory.flavorHeapCenter;
    // The tray is 3 x 2, its middle 0.3 in front of the heap's centre; be generous.
    return Math.abs(at.x - c.x) < 2.1 && Math.abs(at.z - (c.z + 0.3)) < 1.6;
  }

  /** Shovel a load of finished popcorn off the butter & salt tray. */
  private scoopPopcorn(): void {
    this.player.play("scoop");
    this.sound.play("scoop");
    this.popcorn = Math.min(PACKING.scoop, this.finished);
    this.finished -= this.popcorn;
  }

  /**
   * Fling the popcorn on the shovel into the box on the belt, if one's parked
   * close by. Only what fits goes; the rest stays on the shovel. Anywhere
   * else, nothing happens: popcorn is never thrown away.
   */
  private pack(): void {
    const box = this.packing.parked;
    if (!box) return;
    const p = this.player;
    const spot = this.packing.spot(box);
    if (flatDistance(p.pos, spot) > PACKING.reach) return;
    const n = Math.min(this.popcorn, this.packing.room(box));
    if (n <= 0) return;
    p.heading = Math.atan2(spot.x - p.pos.x, spot.z - p.pos.z);
    p.play("toss");
    this.sound.play("toss");
    p.root.rotation.y = p.heading;
    p.root.updateMatrixWorld(true);
    const from = p.blade.getWorldPosition(new THREE.Vector3());
    this.popcorn -= n;
    this.packing.expect(box, n);
    for (let i = 0; i < n; i++) {
      const to = this.packing.dropSpot(box);
      this.puffs.arc(from, to, 1 + Math.random() * 0.4, 0.45 + Math.random() * 0.25, () => {
        this.packing.land(box);
        this.sound.play("plop", { pitch: 0.8 + Math.random() * 0.4 });
      }, BUTTERED);
    }
  }

  /**
   * Keep the sun's shadow box centred on the worker, so there are shadows out
   * in the field too. The centre snaps to whole shadow-map texels (in the
   * light's own frame) so shadow edges don't shimmer as the worker walks.
   * In the right half of the factory it stays put over the middle, so the
   * machines at the far left keep their shadows.
   */
  private followSun(): void {
    const sc = this.sun.shadow.camera;
    const texel = (sc.right - sc.left) / this.sun.shadow.mapSize.x;
    const back = SUN_OFFSET.clone().normalize();
    const right = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, back).normalize();
    const up = new THREE.Vector3().crossVectors(back, right);
    const at = this.player.pos.clone();
    at.x = Math.min(at.x, 0);
    const centre = new THREE.Vector3()
      .addScaledVector(right, Math.round(at.dot(right) / texel) * texel)
      .addScaledVector(up, Math.round(at.dot(up) / texel) * texel)
      .addScaledVector(back, at.dot(back));
    this.sun.target.position.copy(centre);
    this.sun.position.copy(centre).add(SUN_OFFSET);
  }

  /** Warm, close haze indoors; pale sky-blue haze, much further out, in the field. */
  private blendFog(): void {
    const outside = clamp((-ROOM.halfX - this.camera.position.x) / 3 + 0.5, 0, 1);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.lerpColors(INDOOR_FOG, OUTDOOR_FOG, outside);
    fog.near = 30 + outside * 15;
    fog.far = 60 + outside * 70;
  }

  private useShovel(): void {
    const p = this.player;
    const fwd = p.forward;
    if (this.kernels.carriedCount > 0) {
      p.play("toss");
      this.sound.play("toss");
      this.kernels.toss(
        fwd.x * SHOVEL.tossForward + p.vel.x,
        SHOVEL.tossUp,
        fwd.z * SHOVEL.tossForward + p.vel.z
      );
    } else {
      p.play("scoop");
      this.sound.play("scoop");
      const at = p.pos.clone().addScaledVector(fwd, 0.9);
      this.kernels.scoop(at, fwd, SHOVEL.reach, SHOVEL.capacity);
    }
  }

  /** Hold the action to push the handle down, let go to let it spring up. One down-and-up is a stroke. */
  private updatePump(dt: number, held: boolean): void {
    const target = held ? 1 : 0;
    const speed = held ? 4 : 3;
    this.pumpDown += clamp(target - this.pumpDown, -speed * dt, speed * dt);
    this.factory.setPumpHandle(this.pumpDown);
    this.player.pumping(held ? this.pumpDown : null);

    if (this.pumpDown > 0.95 && !this.pumpBottomed) {
      this.pumpBottomed = true;
      if (this.bin > 0) this.sound.play("pump");
    }
    if (this.pumpBottomed && this.pumpDown < 0.05) {
      this.pumpBottomed = false;
      const n = Math.min(PUMP.perStroke, this.bin);
      this.bin -= n;
      for (let i = 0; i < n; i++) {
        this.puffs.along(this.factory.pipe, 1.6 + i * 0.12, () => {
          this.finished++;
        });
      }
    }
  }

  private placeCamera(dt: number): void {
    const target = this.player.pos.clone();
    target.y += CAMERA.targetHeight;
    const dir = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch)
    );
    // Pull in if a wall or machine is between the worker and the camera; ease
    // back out once it's clear.
    this.ray.set(target, dir);
    this.ray.far = CAMERA.distance + 0.5;
    const hit = this.ray.intersectObjects(this.factory.cameraBlockers, false)[0];
    const want = hit ? Math.max(1.2, hit.distance - 0.4) : CAMERA.distance;
    this.camDist = want < this.camDist ? want : this.camDist + (want - this.camDist) * Math.min(1, 4 * dt);
    this.camera.position.copy(target).addScaledVector(dir, this.camDist);
    // Backed right up to a wall, the camera can't get far enough behind;
    // slide it along the wall rather than through it.
    const c = this.camera.position;
    // The closer it's squeezed in, the higher it rises, so it looks down over
    // the worker's head instead of into the back of it.
    c.y += (1 - this.camDist / CAMERA.distance) * 3.5;
    // Keep the camera on the worker's side of the left wall, unless it's
    // looking through the open doorway.
    const inDoorway = Math.abs(c.z - DOOR.z) < DOOR.width / 2 - 0.3 && c.y < DOOR.height - 0.3;
    const wallIn = -ROOM.halfX;
    const wallOut = -ROOM.halfX - 1;
    if (!inDoorway) {
      if (target.x > wallIn) c.x = Math.max(c.x, wallIn + 0.25);
      else if (target.x < wallOut) c.x = Math.min(c.x, wallOut - 0.25);
    }
    c.x = Math.min(c.x, ROOM.halfX - 0.25);
    if (c.x > wallOut) {
      // Indoors (or in the wall's thickness): under the ceiling, inside the walls.
      c.z = clamp(c.z, -ROOM.halfZ + 0.25, ROOM.halfZ - 0.25);
      c.y = clamp(c.y, 0.3, (c.x > wallIn ? ROOM.height : DOOR.height) - 0.3);
    } else {
      c.y = Math.max(c.y, 0.3);
    }
    this.camera.lookAt(target);
  }
}

function flatDistance(a: THREE.Vector3, b: THREE.Vector3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
