/** Zerops' documentation, without a slash at its end. */
export const ZEROPS_DOCS_URL = (
  import.meta.env.VITE_ZEROPS_DOCS_URL?.trim() || "https://docs.zerops.io"
).replace(/\/+$/u, "");

/** Where the docs' part about Mate begins. */
export const MATE_DOCS_URL = `${ZEROPS_DOCS_URL}/mate/overview`;
