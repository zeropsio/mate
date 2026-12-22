import {
  Code2Icon,
  KeyRoundIcon,
  LayoutGridIcon,
  PlusIcon,
  ServerIcon,
  SettingsIcon,
  UsersIcon,
} from "lucide-react";
import { useState } from "react";

import { MateMark } from "~/components/MateMark";
import { Button } from "~/components/ui/button";
import { Tab, TabCount, TabLabel, TabPress, TabRow, TabStrip } from "~/components/ui/tab-strip";

import { defineKitSection } from "../kitSection";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";

const PAGES = [
  "Zerops",
  "Code",
  "Vault",
  "Data",
  "Files",
  "Terminal",
  "Browser",
  "Agents",
] as const;

/** Eight pages in a 30rem strip: the ones its edges cut off are "N more", the + stays in reach. */
function ManyTabs() {
  const [active, setActive] = useState<string>("Vault");
  return (
    <div className="flex h-10 w-full max-w-[30rem] items-center rounded-control border border-border bg-background px-2">
      <TabStrip
        action={
          <Button aria-label="Add a page" size="icon-sm" variant="ghost">
            <PlusIcon />
          </Button>
        }
        activeId={active}
        items={PAGES.map((page) => ({ id: page, label: page }))}
        onSelect={setActive}
      >
        {PAGES.map((page) => (
          <Tab
            active={page === active}
            key={page}
            onClick={() => setActive(page)}
            render={<button type="button" />}
            tabId={page}
          >
            {page}
          </Tab>
        ))}
      </TabStrip>
    </div>
  );
}

const PROJECT_TABS = [
  { id: "Overview", Icon: LayoutGridIcon },
  { id: "Places", Icon: ServerIcon },
  { id: "Mates", Icon: MateMark },
  { id: "Access", Icon: UsersIcon },
  { id: "Code", Icon: Code2Icon },
  { id: "General", Icon: SettingsIcon },
] as const;

/** A project's six tabs on a phone: the others fold to their icons, and Places keeps its dot. */
function FoldedWithMark() {
  const [active, setActive] = useState<string>("Overview");
  return (
    <div className="flex h-10 w-full max-w-[22rem] items-center rounded-control border border-border bg-background px-2">
      <TabStrip
        activeId={active}
        items={PROJECT_TABS.map(({ id, Icon }) => ({ id, label: id, icon: <Icon /> }))}
      >
        {PROJECT_TABS.map(({ id, Icon }) => (
          <Tab
            active={id === active}
            key={id}
            mark={id === "Places" ? { tone: "danger", label: "Something here failed" } : undefined}
            tabId={id}
          >
            <TabPress onClick={() => setActive(id)}>
              <Icon className="size-4" />
              <TabLabel>{id}</TabLabel>
            </TabPress>
          </Tab>
        ))}
      </TabStrip>
    </div>
  );
}

const VIEWS = [
  { id: "All" },
  { id: "Needs you", count: 12, waiting: true },
  { id: "Mine", count: 28 },
] as const;

/** A page's own views beside its title: three, all in reach, two of them counted. */
function PageViews() {
  const [active, setActive] = useState<string>("All");
  return (
    <TabRow>
      {VIEWS.map((view) => (
        <Tab
          active={view.id === active}
          key={view.id}
          onClick={() => setActive(view.id)}
          render={<button type="button" />}
          tabId={view.id}
        >
          {view.id}
          {"count" in view ? <TabCount waiting={"waiting" in view}>{view.count}</TabCount> : null}
        </Tab>
      ))}
    </TabRow>
  );
}

const TERMINALS = ["Terminal 1", "Terminal 2", "Build log"] as const;

/** The only tab: its name alone, on the page's edge. */
function OneTab() {
  return (
    <div className="flex h-10 w-full max-w-[22rem] items-center">
      <TabStrip activeId="Vault" items={[{ id: "Vault", label: "Vault" }]}>
        <Tab active tabId="Vault">
          <TabPress>
            <KeyRoundIcon />
            <TabLabel>Vault</TabLabel>
          </TabPress>
        </Tab>
      </TabStrip>
    </div>
  );
}

/** Tabs one under another: the open one stands on a row's picked ground. */
function StackedTabs() {
  const [active, setActive] = useState<string>("Terminal 1");
  return (
    <div className="flex w-48 flex-col gap-0.5">
      {TERMINALS.map((terminal) => (
        <Tab active={terminal === active} key={terminal} stacked tabId={terminal}>
          <TabPress onClick={() => setActive(terminal)}>
            <TabLabel>{terminal}</TabLabel>
          </TabPress>
        </Tab>
      ))}
    </div>
  );
}

export default defineKitSection({
  id: "tab-strip",
  title: "TabStrip",
  purpose:
    "Tabs on the bar's own ground, the open one raised on it; a lone tab is its name alone. Past the strip's room the others fold to their icons, a tab's dot kept, and the cut-off ones go to an N more menu, the action never scrolling away.",
  group: "Chosen",
  kind: "Navigation",
  source: "apps/web/src/components/ui/tab-strip.tsx",
  render: () => (
    <Specimens>
      <SpecimenBlock
        note="Past the strip's room the cut-off tabs fold into an N more menu; the + stays in reach."
        title="Fold and overflow"
      >
        <SpecimenGrid size="xl">
          <Specimen label="<TabStrip action items>" note="A panel's eight pages in 30 rem">
            <ManyTabs />
          </Specimen>
          <Specimen
            label="<TabRow> · <TabCount waiting>"
            note="A page's views beside its title, what waits on the person in amber"
          >
            <PageViews />
          </Specimen>
          <Specimen
            label="<TabStrip> · <Tab mark>"
            note="A project's tabs in 22 rem: the others fold to their icons, Places keeps its dot"
          >
            <FoldedWithMark />
          </Specimen>
          <Specimen label="<TabStrip> with one item" note="A panel with one page open">
            <OneTab />
          </Specimen>
          <Specimen label="<Tab stacked>" note="A column of tabs, as the terminal lists its own">
            <StackedTabs />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  ),
});
