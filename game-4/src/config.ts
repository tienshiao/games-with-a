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

/** Windows in the front wall, across from the machines. */
export const WINDOWS = {
  /** Centre of each window along the wall. Add or remove numbers for more or fewer windows. */
  xs: [-11, 0, 11],
  width: 3.6,
  /** Bottom and top of the glass, from the floor. */
  sill: 1,
  top: 4.2,
};

/**
 * The street outside the front windows. It runs along x; these are the z's of
 * its edges (the factory's front wall is at ROOM.halfZ, a sidewalk in between),
 * then the far sidewalk up to where the buildings' fronts stand. Buildings line
 * the far side from `fromX` to `toX`.
 */
export const TOWN = {
  roadFrom: 16.5,
  roadTo: 24.5,
  buildingsZ: 27,
  fromX: -28,
  toX: 58,
};

/** Christmas in the town: the tree's plaza, the banner, and the snow. */
export const CHRISTMAS = {
  /** The big tree stands in a plaza this wide, centred here, across from the middle window. */
  treeX: 0,
  plazaWidth: 12,
  /** The "MERRY CHRISTMAS" banner hangs between the far-side lamps nearest this x. */
  bannerX: 23,
  /** How many snowflakes fall over the town, and from how high. */
  flakes: 1200,
  snowTop: 18,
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

/**
 * 5  PACK & SHIP: a belt across the room from butter & salt, running along x into a
 * shipping hatch in the right wall. Empty boxes come out of the box maker at
 * its left end and stop at `fillX`; shovel finished popcorn from the tray into
 * the box. A full box closes, gets taped and rides out through the hatch.
 */
export const PACKING = {
  label: "5  PACK & SHIP",
  color: 0x8d6e63,
  /** The belt's centre line, and where it starts (inside the box maker). */
  z: 5,
  fromX: 11.6,
  /** Where an empty box stops to be filled. */
  fillX: 16,
  beltSpeed: 2.2,
  /** Popcorn one shovel-load picks up off the butter & salt tray. */
  scoop: 15,
  /** Popcorn that fills a box. */
  boxHolds: 30,
  /** Money earned for each box shipped. */
  boxValue: 10,
  /** How close to the parked box the worker must be to pack it. */
  reach: 2.6,
  /** Seconds a full box takes to fold its flaps shut before it ships. */
  closeTime: 0.8,
};
