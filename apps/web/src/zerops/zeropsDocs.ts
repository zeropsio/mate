/** Zerops' documentation, without a slash at its end. */
export const ZEROPS_DOCS_URL = (
  import.meta.env.VITE_ZEROPS_DOCS_URL?.trim() || "https://docs.zerops.io"
).replace(/\/+$/u, "");
