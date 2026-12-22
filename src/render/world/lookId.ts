/** The art direction being built in phase 2. */
export type LookId = 'd';

/** `?look=d`. Anything else is the grey box. */
export const readLook = (): LookId | null => (new URLSearchParams(location.search).get('look') === 'd' ? 'd' : null);
