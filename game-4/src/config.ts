// Every number worth tweaking lives here, so design changes are one edit.
// Distances are in metres, times in seconds, angles in radians.

export const PLAYER = {
  /** Walking speed. */
  speed: 5,
  /** How fast the worker turns to face where they're walking (higher = snappier). */
  turnRate: 12,
  /** Collision radius. */
  radius: 0.45,
};

export const CAMERA = {
  /** How far behind the worker the camera sits, when nothing's in the way. */
  distance: 6,
  /** Height of the point the camera orbits — about the worker's shoulders. */
  targetHeight: 1.6,
  /** Look-up / look-down limits. */
  minPitch: -0.35,
  maxPitch: 1.2,
  startPitch: 0.35,
  fov: 60,
};

export const LOOK = {
  /** Radians per pixel of mouse movement. */
  mouse: 0.0025,
  /** Radians per pixel of finger drag. Fingers move less than mice, so higher. */
  touch: 0.006,
};

export const STICK = {
  /** How far (px) the thumb travels from where it landed for full speed. */
  radius: 60,
  /** Ignore tiny wobbles under this fraction of full tilt. */
  deadZone: 0.12,
  /** Touches starting in this fraction of the screen's width (from the left) drive the stick. */
  zoneWidth: 0.45,
};

export const KERNELS = {
  /** Most kernels that can exist at once. Keeps the iPad's frame rate up. */
  max: 1400,
  /** Kernels per second pouring out of the jammed cleaner. */
  spillRate: 28,
  radius: 0.08,
  gravity: 18,
};

export const SHOVEL = {
  /** Most kernels one scoop holds. */
  capacity: 45,
  /** How far in front of the worker the shovel reaches. */
  reach: 1.6,
  /** Throw speed forward and up when tossing. */
  tossForward: 4.5,
  tossUp: 6.5,
};

export const PUMP = {
  /** Popcorn puffs sent up the pipe per full pump stroke. */
  perStroke: 6,
  /** How close the worker must be to grab the handle. */
  reach: 2.2,
};

/** The factory floor runs from -halfX..halfX and -halfZ..halfZ. */
export const ROOM = { halfX: 22, halfZ: 13, height: 9 };

/**
 * The process, in order. Each station stands against the back wall at `x`.
 * Add, remove or reorder stations here.
 */
export const STATIONS = {
  husker: { label: "1  CORN HUSKER", x: -15, color: 0x4caf50 },
  cleaner: { label: "2  KERNEL CLEANER", x: -6, color: 0x2196f3 },
  popper: { label: "3  POPPER", x: 4, color: 0xe53935 },
  flavor: { label: "4  BUTTER & SALT", x: 16, color: 0xffb300 },
} as const;

/**
 * The corn field outside the factory's left wall. It spans the same z-range as
 * the room (-ROOM.halfZ..ROOM.halfZ) and runs from the wall out to `minX`,
 * where the fence is. Rows run along x, `rowGap` apart, with an aisle lined up
 * with the door.
 */
export const FIELD = {
  minX: -46,
  /** Corn grows between these x's. */
  cornFromX: -26,
  cornToX: -43,
  rowGap: 2,
  /** Distance between stalks along a row. */
  stalkGap: 0.9,
  /** Seconds after picking before a new cob starts to grow, and how long it takes to grow. */
  regrowDelay: 20,
  growTime: 3,
  /** How close (from just in front of the worker) a ripe cob must be to pick it. */
  pickReach: 1.3,
};

/** The barn door in the left wall, out to the field. */
export const DOOR = {
  /** Centre of the doorway along the left wall. */
  z: 0,
  width: 4,
  height: 4.6,
  /** It swings open when the worker is this close. */
  openDistance: 5,
};

export const COBS = {
  /** Most cobs the basket on the worker's back holds. */
  carry: 5,
  /** Kernels each cob turns into once husked. */
  kernelsEach: 40,
  /** Kernels already on their way to the cleaner when the game starts. */
  startingKernels: 120,
  /** Seconds the husker takes per cob. */
  huskTime: 1.2,
  /** How close to the intake crate the worker must be to load cobs in. */
  loadReach: 2.6,
};
