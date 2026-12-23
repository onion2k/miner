/**
 * Which drawing of the caves a save is of. What a save says of the cave it stands in (rubble, barrels, geodes, lamps,
 * walls, chambers, what is left) is said of one drawing and is nonsense in another, so a save of any other, or of none,
 * begins its cave again. Raised whenever the caves are drawn again.
 *
 * It is on its own, and imports nothing, so that the smoke tests, which run in Node and cannot load the physics
 * package, can write a save of the caves as they are drawn now.
 */
export const LAYOUT = 3;
