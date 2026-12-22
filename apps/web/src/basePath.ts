import { normalizeBasePath } from "@t3tools/shared/basePath";

/**
 * The path prefix this bundle is served under.
 *
 * Vite bakes its `base` option into `import.meta.env.BASE_URL` (always with a
 * trailing slash). The router and window-origin environment target read it here.
 */
export const appBasePath = (): string => normalizeBasePath(import.meta.env.BASE_URL);

/** The same prefix in the trailing-slash form the router and `<base>` expect. */
export const appBasePathHref = (): string => `${appBasePath()}/`;

/** The browser's `pathname` without the app's base: the path the router's routes name. */
export const appPathOf = (pathname: string): string => {
  const base = appBasePath();
  return pathname.startsWith(base) ? pathname.slice(base.length) : pathname;
};
