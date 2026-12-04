export const count = (xs: string[]) => { let c = 0; for (const x of xs) if (new RegExp('^item-\\d+$').test(x)) c++; return c; };
