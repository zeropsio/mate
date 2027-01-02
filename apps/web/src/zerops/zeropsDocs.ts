/** Zerops' documentation, without a slash at its end. */
export const ZEROPS_DOCS_URL = (
  import.meta.env.VITE_ZEROPS_DOCS_URL?.trim() || "https://docs.zerops.io"
).replace(/\/+$/u, "");

/** Where the docs' part about Mate begins. */
export const MATE_DOCS_URL = `${ZEROPS_DOCS_URL}/mate/overview`;

/** What a project's own words mean, each on the page that says the rest. */
export const PROJECT_DOCS = {
  places: `${ZEROPS_DOCS_URL}/mate/under-the-hood#boundaries`,
  words: `${ZEROPS_DOCS_URL}/mate/how-it-works#your-project`,
  access: `${ZEROPS_DOCS_URL}/mate/team#sees`,
  board: `${ZEROPS_DOCS_URL}/mate/how-it-works#how-work-moves`,
  presses: `${ZEROPS_DOCS_URL}/mate/how-it-works#presses`,
  spend: `${ZEROPS_DOCS_URL}/mate/usage#infrastructure`,
  code: `${ZEROPS_DOCS_URL}/mate/git`,
  vault: `${ZEROPS_DOCS_URL}/mate/secrets#scope`,
  domains: `${ZEROPS_DOCS_URL}/mate/domains#dns`,
  copies: `${ZEROPS_DOCS_URL}/mate/which-address#main-preview`,
  destination: `${ZEROPS_DOCS_URL}/mate/domains#destination`,
  pool: `${ZEROPS_DOCS_URL}/mate/under-the-hood#draft-pool`,
  release: `${ZEROPS_DOCS_URL}/mate/release#next`,
  stages: `${ZEROPS_DOCS_URL}/mate/stages`,
  asks: `${ZEROPS_DOCS_URL}/mate/across-projects`,
  models: `${ZEROPS_DOCS_URL}/mate/agents`,
  agents: `${ZEROPS_DOCS_URL}/mate/agents#connect`,
} as const;
