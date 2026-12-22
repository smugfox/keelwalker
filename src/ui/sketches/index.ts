import type { ComponentType } from 'react';
import type { Game } from '../../game';
import type { LookId } from '../../render/world/lookId';
import { HudD } from './HudD';

/** The HUD sketch for the art direction. */
export const SKETCHES: Record<LookId, ComponentType<{ game: Game }>> = { d: HudD };
