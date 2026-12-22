/** The art direction in use. */
export type LookId = 'd';

/** The battlefield look, unless the address says `?look=grey` for the plain test boxes. */
export const readLook = (): LookId | null => (new URLSearchParams(location.search).get('look') === 'grey' ? null : 'd');
