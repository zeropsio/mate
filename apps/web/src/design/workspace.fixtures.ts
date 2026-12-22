/**
 * Fixtures only. A Mate's folder for the design mount (`FlowEvidence.workspace`), which reads it
 * through the product's own workspace reads: each path with what a file holds (`null` for a
 * folder), `"failed"` for a listing that fails, `"reading"` for one never answered.
 */
export type WorkspaceFixture = Readonly<Record<string, string | null>> | "failed" | "reading";
