export const count = (xs: string[], p: string) => { let c = 0; for (const x of xs) if (new RegExp(p).test(x)) c++; return c; };   // dynamic pattern
export const lit = (xs: string[]) => xs.filter((x) => /^item-\d+$/.test(x));                                                     // literal: free in V8
export const g = (xs: string[]) => { for (const x of xs) { new RegExp('a', 'g').test(x); } };                                      // stateful flag
export const once = () => new RegExp('^a$');
