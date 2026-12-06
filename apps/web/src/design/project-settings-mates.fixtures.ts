const errorLine = "The requested model is unavailable for this account.";
const row = { spent: "$12.40 this month", owner: "Yours", agents: "Shared key" } as const;

export const stoppedWork = {
  name: "Pax",
  errorLine,
  row,
  chip: { label: "Work stopped", tone: "danger", stoppedReason: errorLine },
  rowLine: `${row.spent} · ${row.owner} · ${errorLine}`,
  detailLine: `${errorLine} · ${row.owner}`,
} as const;
