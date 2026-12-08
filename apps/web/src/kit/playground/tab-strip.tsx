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
import { useState, type ComponentProps, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Tab, TabLabel, TabPress, TabStrip } from "~/components/ui/tab-strip";

import { definePlayground, jsxCode, jsxElement } from "../kitPlayground";
import { variantsOf } from "../specimenLabel";

const SIZES = variantsOf<NonNullable<ComponentProps<typeof Tab>["size"]>>({ sm: true, md: true });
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
const COUNTS = ["3", "5", "8"] as const;
/** What the strip does once the names no longer fit: icons for tabs with one, ⋯ for tabs without. */
const FOLDS = variantsOf<NonNullable<ComponentProps<typeof TabStrip>["fold"]>>({
  icons: true,
  menu: true,
});
/** The strip's room, in rem: past what its names fit, the other tabs fold to their icons, or with fold="menu" the last ones move into ⋯. */
const WIDTHS = {
  "20": "flex h-10 w-80 items-center border border-border bg-background px-2",
  "30": "flex h-10 w-[30rem] items-center border border-border bg-background px-2",
  "44": "flex h-10 w-[44rem] items-center border border-border bg-background px-2",
} as const;
const WIDTH_IDS = Object.keys(WIDTHS) as (keyof typeof WIDTHS)[];

function Strip({
  size,
  count,
  width,
  action,
  underline,
  fold,
}: {
  readonly size: (typeof SIZES)[number];
  readonly count: (typeof COUNTS)[number];
  readonly width: keyof typeof WIDTHS;
  readonly action: boolean;
  readonly underline: boolean;
  readonly fold: (typeof FOLDS)[number];
}) {
  // A strip that folds into ⋯ is one of tabs with no icon.
  const withIcon = fold === "icons";
  const pages = PAGES.slice(0, Number(count));
  const [active, setActive] = useState<string>("Vault");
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
        fold={fold}
        items={pages.map(({ id, icon }) => ({ id, label: id, icon: withIcon ? icon : undefined }))}
        onSelect={setActive}
      >
        {pages.map(({ id, icon }) => (
          <Tab
            active={id === active}
            key={id}
            size={size}
            tabId={id}
            underline={underline ? "var(--color-status-busy)" : undefined}
          >
            <TabPress onClick={() => setActive(id)}>
              {withIcon ? icon : null}
              <TabLabel>{id}</TabLabel>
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
  imports: 'import { Tab, TabLabel, TabPress, TabStrip } from "~/components/ui/tab-strip";',
  controls: {
    size: { kind: "enum", options: SIZES, note: "sm: a panel's pages; md: a page's own views" },
    count: { kind: "enum", options: COUNTS, note: "how many tabs are open" },
    width: { kind: "enum", options: WIDTH_IDS, note: "the strip's room, in rem" },
    action: { kind: "boolean", note: "a press after the tabs that never scrolls away" },
    underline: { kind: "boolean", note: "a colored line below the name of the selected tab" },
    fold: {
      kind: "enum",
      options: FOLDS,
      note: "icons: the others fold to their icons; menu: tabs with no icon, the last ones but the open one move into ⋯",
    },
  },
  initial: { size: "sm", count: "8", width: "30", action: true, underline: false, fold: "icons" },
  render: ({ size, count, width, action, underline, fold }) => (
    <Strip
      action={action}
      count={count}
      fold={fold}
      key={count}
      size={size}
      underline={underline}
      width={width}
    />
  ),
  jsx: ({ size, action, underline, fold }) =>
    jsxElement(
      "TabStrip",
      {
        activeId: "Vault",
        fold,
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
          size,
          underline: underline ? "var(--color-status-busy)" : undefined,
        },
        fold === "menu"
          ? "<TabPress>\n  <TabLabel>{page.label}</TabLabel>\n</TabPress>"
          : "<TabPress>\n  {page.icon}\n  <TabLabel>{page.label}</TabLabel>\n</TabPress>",
        { size: "sm" },
      ),
      { fold: "icons" },
    ),
  usage: {
    do: [
      "Use sm for a panel's pages and md for a page's own views.",
      "Give every tab an icon and its name in TabLabel: past the strip's room the others fold to their icons by themselves.",
      "Put the add press in action: it stays in reach however many tabs are open.",
      "Give tabs with no icon (a page's fixed tabs) fold=\"menu\": past the strip's room the last ones but the open one move into ⋯.",
    ],
    dont: [
      "Wrap the strip to a second line: it scrolls, and the cut-off ones go to N more.",
      "Use tabs for a choice that filters one list: that is a ToggleGroup.",
    ],
  },
});
