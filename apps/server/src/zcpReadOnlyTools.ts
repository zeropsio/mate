/**
 * The zcp tools that change nothing by themselves: those annotated `ReadOnlyHint` in zcp
 * `internal/tools/*.go` (read at zcp 5721cbf1e). A proposal among them only puts a card before a
 * person, who decides it there. A supervised session runs these without asking (OpenCode's rules,
 * Claude's pre-approved tools); every other zcp tool changes the project (deploy, env, import,
 * manage, delete, …) and asks, so a prompt-injected agent cannot act unasked. A tool zcp adds asks
 * until it is named here.
 */
export const ZCP_READ_ONLY_TOOLS: ReadonlySet<string> = new Set([
  "zerops_board_list",
  "zerops_board_propose",
  "zerops_check_log",
  "zerops_discover",
  "zerops_events",
  "zerops_export",
  "zerops_knowledge",
  "zerops_list_mates",
  "zerops_logs",
  "zerops_mirror",
  "zerops_observe",
  "zerops_org_overview",
  "zerops_org_propose_access",
  "zerops_org_propose_domain",
  "zerops_org_propose_env",
  "zerops_org_propose_message",
  "zerops_org_propose_service",
  "zerops_org_services",
  "zerops_origin",
  "zerops_preprocess",
  "zerops_verify",
]);

/**
 * The reads a live crewmate runs past its owner's gate: a subset of ZCP_READ_ONLY_TOOLS chosen
 * for its work. Widening it widens the crew boundary, so a tool joins it on purpose only.
 */
export const ZCP_CREW_READ_TOOLS: ReadonlySet<string> = new Set([
  "zerops_discover",
  "zerops_events",
  "zerops_export",
  "zerops_knowledge",
  "zerops_logs",
  "zerops_observe",
  "zerops_preprocess",
]);
