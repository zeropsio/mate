/**
 * A Mate's crewmates as one cluster after its name (`SidebarCrewMinis`), in the left menu at
 * 435 px: crews of one, three and seven at work, one finished, one asking, two crews with one at
 * work by its pulse, at rest — and one row
 * that plays a crew's life on a loop (two at work, one finishes, one comes to ask), for the motion.
 *
 * Served by the dev server at `/design-minis.html` (`?theme=dark`). Open it at 1786 × 1000.
 *
 * Fixtures only, invented names. Nothing here ships — `design-minis.html` is not `index.html`,
 * and no route imports this module.
 */
import { ThreadId } from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import type { CrewDigest, MateThreadKind } from "@t3tools/shared/mateLink";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { SidebarCrewMinis, useCrewRows } from "~/components/zerops/crew/SidebarCrewMinis";
import type { SidebarCrewRead } from "~/components/zerops/crew/SidebarCrewMinis.logic";
import { Row as KitRow } from "~/components/ui/row";
import { MateFace } from "~/components/zerops/primitives";
import "../index.css";

const MENU_WIDTH = 435;

const CREW: ReadonlyArray<readonly [string, MateTintId]> = [
  ["Ada", "violet"],
  ["Bo", "sky"],
  ["Cy", "coral"],
  ["Dee", "rose"],
  ["Eve", "olive"],
  ["Fay", "amber"],
  ["Gus", "sand"],
];

/**
 * A crew of `size`, Ada leading, each crewmate's chat in the kind `kinds` gives, idle else; `more`
 * adds the Mate's other crews (their crewmates, and each crew's pulse).
 */
function crew(
  size: number,
  kinds: Readonly<Record<string, MateThreadKind>> = {},
  more: Pick<CrewDigest, "others" | "crews"> = {},
): SidebarCrewRead {
  const digest: CrewDigest = {
    ...more,
    crewmates: CREW.slice(0, size).map(([name, tint], index) => ({
      handle: name.toLowerCase(),
      displayName: name,
      tint,
      lead: index === 0,
      threadId: ThreadId.make(`thread-${name.toLowerCase()}`),
      threadKind: kinds[name] ?? "idle",
      loginKey: null,
    })),
    attention: [],
    readyTasks: [],
    personLands: true,
  };
  return { status: "applied", crew: digest };
}

interface Row {
  readonly id: string;
  readonly project: string;
  readonly mate: string;
  readonly tint: MateTintId;
  readonly line: string;
  readonly time: string;
  readonly read: SidebarCrewRead;
}

const ROWS: ReadonlyArray<Row> = [
  {
    id: "one-working",
    project: "Ledger",
    mate: "Vira",
    tint: "slate",
    line: "Moving the invoices to the new table",
    time: "2m",
    read: crew(1, { Ada: "working" }),
  },
  {
    id: "three-working",
    project: "Storefront",
    mate: "Noor",
    tint: "amber",
    line: "Splitting the checkout into steps",
    time: "4m",
    read: crew(3, { Ada: "working", Bo: "working", Cy: "working" }),
  },
  {
    id: "three-mixed",
    project: "Atlas",
    mate: "Pim",
    tint: "olive",
    line: "Bo needs you",
    time: "9m",
    read: crew(3, { Bo: "input", Cy: "working" }),
  },
  {
    id: "seven",
    project: "Harbour",
    mate: "Quill",
    tint: "rose",
    line: "Dee needs you",
    time: "1h",
    read: crew(7, { Dee: "approval", Bo: "working", Eve: "working", Fay: "working" }),
  },
  {
    // Two crews: the first's crewmates rest, Fay works in the second (its pulse): she comes first
    // in colour, the others recede into the menu's grey.
    id: "two-crews-pulse",
    project: "Quarry",
    mate: "Sol",
    tint: "violet",
    line: "Fay: The search index builds in the background now",
    time: "6m",
    read: crew(
      4,
      {},
      {
        others: [
          { handle: "eve", displayName: "Eve", tint: "olive", lead: true },
          { handle: "fay", displayName: "Fay", tint: "amber", lead: false },
        ],
        crews: [
          {
            crew: "main",
            name: "Checkout",
            pulse: { kind: "waits", since: "2026-12-21T10:00:00.000Z", who: [], on: "crew" },
          },
          {
            crew: "search",
            name: "Search",
            pulse: { kind: "works", since: "2026-12-21T10:00:00.000Z", who: ["fay"] },
          },
        ],
      },
    ),
  },
  {
    id: "seven-rest",
    project: "Orchard",
    mate: "Rook",
    tint: "sky",
    line: "Shipped the search filters",
    time: "3h",
    read: crew(7),
  },
];

/** A crew's life on a loop: two at work, Cy finishes, Bo comes to ask, all at work again. */
const LIFE: ReadonlyArray<Readonly<Record<string, MateThreadKind>>> = [
  { Ada: "working", Bo: "working", Cy: "working" },
  { Ada: "working", Bo: "working" },
  { Ada: "working", Bo: "input" },
  { Ada: "working", Bo: "working", Cy: "working" },
];
const LIFE_READS = LIFE.map((kinds) => crew(3, kinds));

function MateRow({ row }: { readonly row: Row }) {
  const facts = useCrewRows([
    { projectId: row.id, mine: true, name: row.mate, read: row.read },
  ]).get(row.id);
  return (
    <KitRow
      badges={facts === undefined ? undefined : <SidebarCrewMinis facts={facts} />}
      data-harness-row={row.id}
      data-zerops-surface="sidebar-mate"
      lead={<MateFace greets size={32} state="working" tint={row.tint} />}
      line={row.line}
      meta={row.time}
      pressable
      render={<button type="button" />}
      size="lg"
      title={
        <>
          {row.project} <span className="font-normal text-muted-foreground">· {row.mate}</span>
        </>
      }
    />
  );
}

function LiveRow() {
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setBeat((current) => (current + 1) % LIFE.length), 3000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <MateRow
      row={{
        id: "live",
        project: "Workshop",
        mate: "Tova",
        tint: "violet",
        line: ["All three at work", "Cy finished", "Bo asks you", "Back at work"][beat] ?? "",
        time: "now",
        read: LIFE_READS[beat]!,
      }}
    />
  );
}

function Harness() {
  return (
    <div className="flex h-screen bg-background">
      <aside
        className="flex h-screen shrink-0 flex-col gap-1 border-e border-border bg-sidebar p-2 text-sidebar-foreground"
        data-sidebar="sidebar"
        style={{ width: MENU_WIDTH }}
      >
        {ROWS.map((row) => (
          <MateRow key={row.id} row={row} />
        ))}
        <LiveRow />
      </aside>
    </div>
  );
}

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
