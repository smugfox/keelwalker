/** The three art directions being tried in phase 2. Two of them will be deleted. */
export type LookId = 'a' | 'b' | 'c';

/** `?look=a`, `b` or `c`. Anything else is the grey box. */
export const readLook = (): LookId | null => {
  const raw = new URLSearchParams(location.search).get('look');
  return raw === 'a' || raw === 'b' || raw === 'c' ? raw : null;
};
