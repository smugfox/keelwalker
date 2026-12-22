import { createLookD } from './lookD';
import { readLook } from './lookId';
import type { Look, LookContext } from './stage';

/** The art direction named in the address, or null for the grey box. */
export const createLook = (ctx: LookContext): Look | null => (readLook() === 'd' ? createLookD(ctx) : null);
