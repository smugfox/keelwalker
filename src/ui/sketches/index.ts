import type { ComponentType } from 'react';
import type { Game } from '../../game';
import type { LookId } from '../../render/world/lookId';
import { HudA } from './HudA';
import { HudB } from './HudB';
import { HudC } from './HudC';

/** HUD sketches for the three art directions. One survives phase 2. */
export const SKETCHES: Record<LookId, ComponentType<{ game: Game }>> = { a: HudA, b: HudB, c: HudC };
