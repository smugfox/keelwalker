import { MeshStandardMaterial } from 'three';
import type { PaintId } from '../../types';
import { type Camo, type Maps, armorMaps } from '../world/surface';
import type { ShipStyle } from './ship';

/** The colors a mech is built in. They go into the geometry as vertex colors. */
export interface PaintD {
  base: number;
  /** Second shade of the base coat, for overlapping plates. */
  alt: number;
  /** Frames and structure under the armor. */
  dark: number;
  metal: number;
  steel: number;
  cable: number;
  glass: number;
  /** Stenciled numbers. */
  mark: number;
  /** Unit stripe. */
  stripe: number;
  light: number;
  lens: number;
  number: string;
}

export const PLAYER_D: PaintD = {
  base: 0x58573f, alt: 0x4b4e39, dark: 0x2a2b26, metal: 0x4b4c4c, steel: 0x9b9c9a, cable: 0x1a1a1b, glass: 0x0a1014,
  mark: 0xb5af92, stripe: 0x7c3423, light: 0xffe9b8, lens: 0x9fe8ff, number: '27',
};
export const ENEMY_D: PaintD = {
  base: 0x777a7d, alt: 0x64686c, dark: 0x2b2c2f, metal: 0x444446, steel: 0x8e8f92, cable: 0x161617, glass: 0x140c0c,
  mark: 0xc9c9c2, stripe: 0xb08a2a, light: 0xff3b24, lens: 0xff8a5c, number: '61',
};

/** A paint that is drawn. `grey` is not one: it means none was chosen, see `paintOf`. */
export type DrawnPaintId = Exclude<PaintId, 'grey'>;

export interface Paint {
  colors: PaintD;
  /** The camouflage laid over the base coat by the armor texture. */
  camo: Camo;
}

/**
 * Every paint job, as in the table in docs/ART.md. The player's four differ in the base coat, the
 * camouflage, the stripe and the stencils. Frames, steel, glass and lamps are the same on all of
 * them, so a mech is still the player's by its lamps whatever its coat.
 */
export const PAINTS: Record<DrawnPaintId, Paint> = {
  olive: { colors: PLAYER_D, camo: { mid: 0x97a283, dark: 0x66594b, splinter: false, seed: 3 } },
  sand: {
    colors: { ...PLAYER_D, base: 0x8f7f5e, alt: 0x7b6d52, stripe: 0x2f3b33, mark: 0x2a2b26 },
    camo: { mid: 0xb3a88f, dark: 0x7d6c58, splinter: false, seed: 5 },
  },
  primer: {
    colors: { ...PLAYER_D, base: 0x624236, alt: 0x543a30, stripe: 0xb5af92, mark: 0xb5af92 },
    camo: { mid: 0xa59a8e, dark: 0x6e625a, splinter: true, seed: 11 },
  },
  soot: {
    colors: { ...PLAYER_D, base: 0x4b5049, alt: 0x41463f, stripe: 0xa8842c, mark: 0x8f8b76 },
    camo: { mid: 0x9aa093, dark: 0x5c6058, splinter: true, seed: 2 },
  },
  enemy: { colors: ENEMY_D, camo: { mid: 0x9da1a8, dark: 0x8f7468, splinter: true, seed: 8 } },
};

/**
 * The paint a loadout is drawn in. `grey` belongs to the grey boxes of `?look=grey` and to test
 * loadouts. Where a drawn mech carries it, it gets its side's own paint.
 */
export const paintOf = (paint: PaintId, enemy: boolean): DrawnPaintId => (paint === 'grey' ? (enemy ? 'enemy' : 'olive') : paint);

/**
 * Armor textures and materials for each paint, baked the first time one is asked for and kept.
 * A bake takes a moment, so ask ahead of need where a stall would show.
 */
export class PaintShop {
  private readonly baked = new Map<DrawnPaintId, Maps>();

  constructor(private readonly anisotropy: number) {}

  has(id: DrawnPaintId): boolean {
    return this.baked.has(id);
  }

  maps(id: DrawnPaintId): Maps {
    let maps = this.baked.get(id);
    if (!maps) {
      maps = armorMaps(PAINTS[id].camo);
      maps.map.anisotropy = maps.bumpMap.anisotropy = maps.roughnessMap.anisotropy = this.anisotropy;
      this.baked.set(id, maps);
    }
    return maps;
  }

  /** A new material in this paint. Whoever asks owns it and disposes of it. */
  material(id: DrawnPaintId): MeshStandardMaterial {
    return new MeshStandardMaterial({ ...this.maps(id), bumpScale: 1.6, roughness: 1, metalness: 0.2, vertexColors: true });
  }

  style(id: DrawnPaintId): ShipStyle {
    return { paint: () => this.material(id) };
  }

  dispose(): void {
    for (const maps of this.baked.values()) {
      maps.map.dispose();
      maps.bumpMap.dispose();
      maps.roughnessMap.dispose();
    }
    this.baked.clear();
  }
}
