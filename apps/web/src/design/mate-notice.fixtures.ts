import type { HqChange } from "@t3tools/shared/hqChanges";
import type { ComponentProps } from "react";

import type { MateMessageRow } from "~/components/zerops/MateMessageRow";
import type { EvidenceFixture } from "./mount";

type NoticeProps = ComponentProps<typeof MateMessageRow>;

const orgId = "notice-fixture";
const deliveredAt = "2026-11-25T12:00:00Z";
const settledAt = "2026-11-25T12:10:00Z";

export const repairNotice = {
  item: {
    id: "colours-conflict",
    kind: "notice",
    about: {
      appId: "app",
      repo: "web",
      number: 6,
      branch: "colours",
      head: "a".repeat(40),
      conflict: { version: 2, paths: ["web/index.ts", "web/theme.ts"] },
    },
  },
  text: "Please merge main into the branch for change #6 of web, resolve the conflicts, and push the branch.",
  mateName: "Wren",
  markdownCwd: undefined,
  threadRef: undefined,
  skills: [],
} satisfies NoticeProps;

const { appId, repo, number, branch, head } = repairNotice.item.about;

const conflictingChange: HqChange = {
  appId,
  repo,
  number,
  branch,
  head,
  mateProjectId: "wren",
  title: "Adjust theme colours",
  body: "",
  state: "open",
  mergedSha: null,
  landedHead: null,
  openedAt: deliveredAt,
  mergedAt: null,
  closedAt: null,
  updatedAt: deliveredAt,
  mergeability: "conflict",
  behind: true,
  comments: 0,
  standing: { draft: null, change: { kind: "conflict", mateAsked: true } },
};

export const noticeChanges = {
  conflict: conflictingChange,
  merged: {
    ...conflictingChange,
    state: "merged",
    mergedSha: "b".repeat(40),
    landedHead: head,
    mergedAt: settledAt,
    updatedAt: settledAt,
    mergeability: "already_merged",
    behind: false,
    standing: { draft: null, change: { kind: "merged", reason: "in Mate" } },
  },
  dropped: {
    ...conflictingChange,
    state: "closed",
    closedAt: settledAt,
    updatedAt: settledAt,
    mergeability: "unknown",
    behind: false,
    standing: { draft: null, change: { kind: "dropped", reason: "in Mate" } },
  },
} satisfies Record<string, HqChange>;

export function noticeWithChange(change: HqChange): EvidenceFixture<NoticeProps> {
  const id = `${appId}/changes`;
  return {
    kind: "evidence",
    props: repairNotice,
    evidence: {
      viewer: { activeOrganization: null, user: null },
      account: {
        orgId,
        commits: [
          {
            kind: "baseline-commit",
            scope: `hq:${orgId}:hq-app-detail:${appId}`,
            generation: 0,
            via: "hq-stream",
            members: [id],
            rows: [
              {
                family: "hqAppDetail",
                id,
                revision: { kind: "hq", incarnation: orgId, revision: 1 },
                value: { kind: "changes", value: [change] },
              },
            ],
          },
        ],
      },
    },
  };
}
