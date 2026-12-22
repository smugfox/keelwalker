import { createLookA } from './lookA';
import { createLookB } from './lookB';
import { createLookC } from './lookC';
import { readLook } from './lookId';
import type { Look, LookContext } from './stage';

/** The art direction named in the address, or null for the grey box. */
export const createLook = (ctx: LookContext): Look | null => {
  switch (readLook()) {
    case 'a':
      return createLookA(ctx);
    case 'b':
      return createLookB(ctx);
    case 'c':
      return createLookC(ctx);
    default:
      return null;
  }
};
