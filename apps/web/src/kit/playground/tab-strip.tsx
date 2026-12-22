import {
  BotIcon,
  CodeIcon,
  DatabaseIcon,
  FolderIcon,
  GlobeIcon,
  KeyRoundIcon,
  PlusIcon,
  ServerIcon,
  TerminalIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Tab, TabCount, TabLabel, TabPress, TabStrip } from "~/components/ui/tab-strip";

import { definePlayground, jsxCode, jsxElement } from "../kitPlayground";

/** A panel's pages, in the order the panel opens them. */
const PAGES: ReadonlyArray<{ readonly id: string; readonly icon: ReactNode }> = [
  { id: "Zerops", icon: <ServerIcon /> },
  { id: "Code", icon: <CodeIcon /> },
  { id: "Vault", icon: <KeyRoundIcon /> },
  { id: "Data", icon: <DatabaseIcon /> },
  { id: "Files", icon: <FolderIcon /> },
  { id: "Terminal", icon: <TerminalIcon /> },
  { id: "Browser", icon: <GlobeIcon /> },
  { id: "Agents", icon: <BotIcon /> },
];
const COUNTS = ["1", "3", "5", "8"] as const;
const MARK = { tone: "danger", label: "Something here failed" } as const;
/** The strip's room, in rem: past what its names fit, the other tabs fold to their icons. */
const WIDTHS = {
  "20": "flex h-10 w-80 items-center border border-border bg-background px-2",
  "30": "flex h-10 w-[30rem] items-center border border-border bg-background px-2",
  "44": "flex h-10 w-[44rem] items-center border border-border bg-background px-2",
} as const;
const WIDTH_IDS = Object.keys(WIDTHS) as (keyof typeof WIDTHS)[];

function Strip({
  count,
  width,
  action,
  counted,
  mark,
}: {
  readonly count: (typeof COUNTS)[number];
  readonly width: keyof typeof WIDTHS;
  readonly action: boolean;
  readonly counted: boolean;
  readonly mark: boolean;
}) {
  const pages = PAGES.slice(0, Number(count));
  const [active, setActive] = useState<string>(pages[Math.min(2, pages.length - 1)]?.id ?? "");
  return (
    <div className={WIDTHS[width]}>
      <TabStrip
        action={
          action ? (
            <Button aria-label="Add a page" size="icon-sm" variant="ghost">
              <PlusIcon />
            </Button>
          ) : undefined
        }
        activeId={active}
        items={pages.map(({ id, icon }) => ({ id, label: id, icon }))}
        onSelect={setActive}
      >
        {pages.map(({ id, icon }) => (
          <Tab
            active={id === active}
            key={id}
            mark={mark && id === "Code" ? MARK : undefined}
            tabId={id}
          >
            <TabPress onClick={() => setActive(id)}>
              {icon}
              <TabLabel>{id}</TabLabel>
              {counted && id === "Data" ? <TabCount waiting>{3}</TabCount> : null}
            </TabPress>
          </Tab>
        ))}
      </TabStrip>
    </div>
  );
}

export default definePlayground({
  section: "tab-strip",
  name: "TabStrip",
  imports:
    'import { Tab, TabCount, TabLabel, TabPress, TabStrip } from "~/components/ui/tab-strip";',
  controls: {
    count: { kind: "enum", options: COUNTS, note: "how many tabs are open" },
    width: { kind: "enum", options: WIDTH_IDS, note: "the strip's room, in rem" },
    action: { kind: "boolean", note: "a press after the tabs that never scrolls away" },
    counted: { kind: "boolean", note: "how many wait on the person in Data, after its name" },
    mark: { kind: "boolean", note: "a dot on Code: something inside failed; kept when it folds" },
  },
  initial: { count: "8", width: "30", action: true, counted: false, mark: false },
  render: ({ count, width, action, counted, mark }) => (
    <Strip action={action} count={count} key={count} mark={mark} counted={counted} width={width} />
  ),
  jsx: ({ action, counted, mark }) =>
    jsxElement(
      "TabStrip",
      {
        activeId: "Vault",
        items: jsxCode("pages"),
        onSelect: jsxCode("setActive"),
        action: action
          ? jsxCode('<Button aria-label="Add a page" size="icon-sm" variant="ghost">…</Button>')
          : undefined,
      },
      jsxElement(
        "Tab",
        {
          active: jsxCode("page.id === active"),
          tabId: jsxCode("page.id"),
          mark: mark ? jsxCode('{ tone: "danger", label: "Something here failed" }') : undefined,
        },
        counted
          ? "<TabPress>\n  {page.icon}\n  <TabLabel>{page.label}</TabLabel>\n  <TabCount waiting>{page.count}</TabCount>\n</TabPress>"
          : "<TabPress>\n  {page.icon}\n  <TabLabel>{page.label}</TabLabel>\n</TabPress>",
      ),
    ),
  usage: {
    do: [
      "Give every tab an icon and its name in TabLabel: past the strip's room the others fold to their icons by themselves.",
      "Put the add press in action: it stays in reach however many tabs are open.",
      "Give a tab a mark when something inside it needs a person: its dot stays when the tab folds to its icon.",
    ],
    dont: [
      "Wrap the strip to a second line: it scrolls, and the cut-off ones go to N more.",
      "Use tabs for a value the person sets: that is a ToggleGroup.",
      "Put a Badge in a tab: its count is a TabCount, a plain figure after the name.",
    ],
  },
});
