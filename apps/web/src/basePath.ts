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
