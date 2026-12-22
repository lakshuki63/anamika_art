declare const __PORTABLE__: boolean;
export const PORTABLE = __PORTABLE__;
/** Resolve a site path such as /art/x.png against wherever the site is hosted. */
export const asset = (path: string) =>
  /^(https?:|data:|blob:)/.test(path) ? path : new URL(import.meta.env.BASE_URL + path.replace(/^\//, ''), document.baseURI).href;
