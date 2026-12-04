import type { AppWorkRow } from "@t3tools/client-runtime/data";

import { Button } from "~/components/ui/button";
import { StatusPanelView } from "~/components/zerops/work/StatusPanel";
import { WorkBatchHost } from "~/components/zerops/work/WorkBatchStep";
import type { WorkBatchState } from "~/components/zerops/work/workBatch.logic";
import { WorkRow } from "~/components/zerops/work/WorkRow";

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

export function statusWorkRows(count: number): ReadonlyArray<AppWorkRow> {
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
    return {
      key: `c:web:${number}`,
      title,
      change: { repo: "web", number },
      task: null,
      state: index >= 11 ? "merged" : checked || checking ? "checked" : "making",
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
      ...(batch === undefined ? {} : { batch }),
    };
  });
}

export const batchIdle = { kind: "idle" } as const satisfies WorkBatchState;

export function StatusExample({
  count,
  release = false,
}: {
  readonly count: number;
  readonly release?: boolean;
}) {
  const rows = statusWorkRows(count);
  const checked = rows.filter((row) => row.state === "checked").length;
  const view = {
    rows,
    checked,
    making: rows.filter((row) => row.state === "making").length,
    notStarted: 0,
    waiting: new Set(rows.filter(({ ask }) => ask !== null).map(({ key }) => key)),
    release: release ? { tag: "v1.2.0", count: 2 } : undefined,
  };

  return (
    <WorkBatchHost back="Your work">
      {(onBatch) => (
        <StatusPanelView
          groupId="guestbook"
          mate={mate}
          onBatch={onBatch}
          openRelease={noop}
          view={view}
        >
          {(row) => (
            <WorkRow
              action={row.ask?.kind === "accept" ? <Button size="xs">Accept</Button> : undefined}
              compact
              current={row.change?.number === 1}
              line={
                row.busy.includes("preview")
                  ? { activity: { words: "Checking", tone: "busy" }, time: "2m" }
                  : {
                      words: row.ask?.kind === "accept" ? "Ready to try" : undefined,
                      time: "12m",
                    }
              }
              mate={mate}
              number={`#${row.change?.number}`}
              onOpen={noop}
              title={row.title}
            />
          )}
        </StatusPanelView>
      )}
    </WorkBatchHost>
  );
}
