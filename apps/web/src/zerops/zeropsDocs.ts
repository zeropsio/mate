/** Zerops' documentation, without a slash at its end. */
export const ZEROPS_DOCS_URL = (
  import.meta.env.VITE_ZEROPS_DOCS_URL?.trim() || "https://docs.zerops.io"
).replace(/\/+$/u, "");

/** Where the docs' part about Mate begins. */
export const MATE_DOCS_URL = `${ZEROPS_DOCS_URL}/mate/overview`;

/** What a project's own words mean, each on the page that says the rest. */
export const PROJECT_DOCS = {
  places: `${ZEROPS_DOCS_URL}/mate/under-the-hood#boundaries`,
  mates: `${ZEROPS_DOCS_URL}/mate/how-it-works#your-project`,
  access: `${ZEROPS_DOCS_URL}/mate/team#sees`,
  board: `${ZEROPS_DOCS_URL}/mate/how-it-works#how-work-moves`,
} as const;
