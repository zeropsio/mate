import type { AppWorkRow } from "@t3tools/client-runtime/data";

import { Button } from "~/components/ui/button";
import { StatusPanelView } from "~/components/zerops/work/StatusPanel";
import { WorkRow } from "~/components/zerops/work/WorkRow";

const mate = { name: "Wren", tint: "sky", shape: "gem" } as const;
const titles = [
  "Add undo for deleted items",
  "Keep recent searches in the sidebar",
  "Fix the order of guestbook entries",
  "Show items that can be restored",
  "Add a footer with contact links",
  "Use the same labels on mobile",
];
const noop = () => {};

export function StatusExample({
  count,
  release = false,
}: {
  readonly count: number;
  readonly release?: boolean;
}) {
  const rows: AppWorkRow[] = titles.slice(0, count).map((title, index) => ({
    key: `c:web:${index + 1}`,
    title,
    change: { repo: "web", number: index + 1 },
    task: null,
    state: index === 1 ? "checked" : "making",
    ask: index === 0 ? { kind: "accept", since: "2026-12-03T20:45:00Z" } : null,
    mine: true,
    holder: { kind: "mate", id: "wren" },
    mate: "wren",
    busy: index === 1 ? ["preview"] : [],
    failed: [],
    stands: null,
  }));
  const checked = rows.some((row) => row.state === "checked") ? 1 : 0;
  const view = {
    rows,
    checked,
    making: rows.length - checked,
    notStarted: 0,
    waits: rows.length === 0 ? 0 : 1,
    release: release ? { tag: "v1.2.0", numbers: [8, 9] } : undefined,
  };

  return (
    <StatusPanelView groupId="guestbook" mate={mate} openRelease={noop} view={view}>
      {(row) => (
        <WorkRow
          action={row.ask === null ? null : <Button size="xs">Accept</Button>}
          compact
          current={row.change?.number === 1}
          line={
            row.state === "checked"
              ? { activity: { words: "Checking", tone: "busy" }, time: "2m" }
              : { words: row.ask === null ? "In the making" : "Ready for you", time: "12m" }
          }
          mate={mate}
          number={`#${row.change?.number}`}
          onOpen={noop}
          title={row.title}
        />
      )}
    </StatusPanelView>
  );
}
