import type { AppWorkRow } from "@t3tools/client-runtime/data";

import { StatusPanelView, WorkStatusList } from "~/components/zerops/work/StatusPanel";
import type { WorkStatusRow } from "~/components/zerops/work/work.logic";
import type { WorkBatchState } from "~/components/zerops/work/workBatch.logic";

const mate = { name: "Wren", tint: "sky", shape: "gem" } as const;
const titles = [
  "Add undo for deleted items",
  "Keep recent searches in the sidebar",
  "Fix the order of guestbook entries",
  "Show items that can be restored",
  "Add a footer with contact links",
  "Use the same labels on mobile",
  "Group saved searches",
  "Use shorter date ranges",
  "Show who added a reply",
  "Remember the active section",
  "Keep new entries in view",
  "Link to a single reply",
  "Share an entry",
  "Make the empty view clearer",
  "Keep the last draft",
  "Send a copy to the author",
  "Add text size controls",
  "Hide empty sections",
  "Check links before posting",
  "Scroll to the saved draft",
];
const noop = () => {};
const since = "2026-12-03T20:45:00Z";
const acceptLink = { appId: "guestbook", repo: "web" };
const steps = {
  ready: {
    cell: "D3",
    tone: "quiet",
    word: "ready to try",
    waits: true,
    primary: { id: "accept", label: "Accept" },
  },
  checked: {
    cell: "C3",
    tone: "quiet",
    word: "checked",
    waits: true,
    primary: { id: "merge", label: "Merge" },
  },
  checking: { cell: "C1", tone: "busy", word: "checking", waits: false },
  failed: { cell: "D6", tone: "failed", word: "check didn’t pass", waits: true },
  working: { cell: "D1", tone: "quiet", word: "working on it", waits: false },
  clash: {
    cell: "C8",
    tone: "quiet",
    word: "clashes with main",
    waits: true,
    primary: { id: "ask-mate", label: "Ask Wren to merge main into it" },
  },
  release: { cell: "M3", tone: "quiet", word: "merged · not live yet", waits: false },
} as const satisfies Record<string, WorkStatusRow["step"]>;

function statusRows(count: number) {
  return titles.slice(0, count).map((title, index) => {
    const number = index + 1;
    const ready = index < 3;
    const checking = count === 5 && index === 4;
    const checked = index === 3 || (count === 20 && index === 4);
    const failed = count === 20 && index === 5;
    const link = { ...acceptLink, number };
    const batch = ready
      ? {
          baseNumber: undefined,
          write: {
            kind: "accept-revision" as const,
            expectedHead: "1".repeat(40),
            expectedText: "2".repeat(40),
            wish: "change" as const,
            link,
          },
        }
      : checked
        ? {
            baseNumber: undefined,
            write: { kind: "merge-reviewed-change" as const, expectedVersion: 1, link },
          }
        : undefined;
    const row: AppWorkRow = {
      key: `c:web:${number}`,
      title,
      change: { repo: "web", number },
      task: null,
      state: checked || checking ? "checked" : "making",
      ask: ready
        ? { kind: "accept", since }
        : checked
          ? { kind: "merge", since }
          : failed
            ? { kind: "fix", since }
            : null,
      mine: true,
      holder: { kind: "mate", id: "wren" },
      mate: "wren",
      busy: checking ? ["preview"] : [],
      failed: failed ? ["preview"] : [],
      stands: null,
      updatedAt: since,
      ...(batch === undefined ? {} : { batch }),
    };
    const step = ready
      ? steps.ready
      : checked
        ? steps.checked
        : checking
          ? steps.checking
          : failed
            ? steps.failed
            : steps.working;
    return { kind: "work", key: row.key, row, step } as const;
  });
}

export function statusWorkRows(count: number): ReadonlyArray<AppWorkRow> {
  return statusRows(count).map(({ row }) => row);
}

export const batchIdle = { kind: "idle" } as const satisfies WorkBatchState;

export function StatusExample({
  count,
  release = false,
  list = false,
}: {
  readonly count: number;
  readonly release?: boolean;
  readonly list?: boolean;
}) {
  const rows: WorkStatusRow[] = statusRows(count).slice(release ? 2 : 0);
  if (release) {
    const first = rows[0];
    if (first?.kind === "work") {
      rows[0] = {
        ...first,
        row: { ...first.row, state: "checked", ask: { kind: "ask-mate", since } },
        step: steps.clash,
      };
    }
    rows.push({
      kind: "release",
      key: "fold:candidate",
      count: 2,
      destination: "release",
      step: steps.release,
      tag: "v1.2.0",
    });
  }
  const view = {
    rows,
    waiting: new Set(rows.filter(({ step }) => step.waits).map(({ key }) => key)),
  };

  return list ? (
    <WorkStatusList groupId="guestbook" mate={mate} onClose={noop} onOpen={noop} rows={rows} />
  ) : (
    <StatusPanelView current="c:web:1" mate={mate} onOpen={noop} onOpenList={noop} view={view} />
  );
}
