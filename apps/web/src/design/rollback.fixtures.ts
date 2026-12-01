import type { RollbackReviewViewProps } from "~/components/zerops/review/ZeropsReleaseReview";

const targetCommit = "7e1c0d2".padEnd(40, "0");

export const rollbackCommitFacts = {
  live: "v0.1.57",
  tag: "v0.1.55",
  services: ["app", "api"],
  where: [
    {
      service: "app",
      line: "goes back to 7e1c0d2",
      code: { repository: "appdev", sha: targetCommit },
    },
    {
      service: "api",
      line: "goes back to 7e1c0d2",
      code: { repository: "apidev", sha: targetCommit },
    },
  ],
} satisfies Pick<RollbackReviewViewProps, "live" | "tag" | "services" | "where">;
