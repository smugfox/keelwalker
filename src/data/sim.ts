export const STEP_HZ = 60;
export const STEP_SECONDS = 1 / STEP_HZ;
/** Longest stretch of real time one frame may simulate. Past this the game slows instead of spiraling. */
export const MAX_FRAME_SECONDS = 0.1;
export const GRAVITY = 9.81;
/** If a mech covers less than this share of its intended step, it was blocked and loses the speed. */
export const BLOCKED_RATIO = 0.9;
export const MAX_SLOPE_DEG = 50;
