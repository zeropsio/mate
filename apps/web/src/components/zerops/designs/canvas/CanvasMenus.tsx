/**
 * The canvas's two menus over one list of acts (`canvasActs.ts`): the command list ⌘P opens, every
 * act with its key, found by its name; and the menu a right press opens where it was pressed, the
 * acts on what is selected and Copy as HTML.
 */
import { memo, useMemo, useState } from "react";

import {
  Command,
  CommandCollection,
  CommandDialog,
  CommandDialogPopup,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
  CommandShortcut,
} from "~/components/ui/command";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuShortcut } from "~/components/ui/menu";

import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import {
  actById,
  CANVAS_ACTS,
  selectedSource,
  type CanvasAct,
  type CanvasActHost,
} from "./canvasActs";

export const CanvasMenus = memo(function CanvasMenus({
  host,
  stage,
}: {
  readonly host: CanvasActHost;
  readonly stage: HTMLElement | null;
}) {
  const menu = useDesignSession((s) => s.menu);
  if (menu?.kind === "commands") return <CommandList_ host={host} stage={stage} />;
  if (menu?.kind === "context") return <ContextMenu at={menu.at} host={host} stage={stage} />;
  return null;
});

/** Runs an act once its menu has closed and the stage has the keys again. */
function useRun(host: CanvasActHost, stage: HTMLElement | null) {
  const store = useDesignSessionStore();
  return (act: CanvasAct) => {
    store.getState().setMenu(null);
    stage?.focus({ preventScroll: true });
    if (act.can(store.getState())) act.run(store, host);
  };
}

// ── ⌘P ─────────────────────────────────────────────────────────────────────────────────────────

function CommandList_({
  host,
  stage,
}: {
  readonly host: CanvasActHost;
  readonly stage: HTMLElement | null;
}) {
  const store = useDesignSessionStore();
  const run = useRun(host, stage);
  const [query, setQuery] = useState("");
  // What can act now comes first in each group; what cannot stays listed, dimmed.
  const groups = useMemo(() => {
    const session = store.getState();
    const words = query.trim().toLowerCase();
    const found = CANVAS_ACTS.filter(
      (act) =>
        (act.offered?.(host) ?? true) && (words === "" || act.name.toLowerCase().includes(words)),
    );
    const byGroup = new Map<string, CanvasAct[]>();
    for (const act of found) byGroup.set(act.group, [...(byGroup.get(act.group) ?? []), act]);
    return [...byGroup].map(([label, acts]) => ({
      label,
      items: acts.toSorted((a, b) => Number(b.can(session)) - Number(a.can(session))),
    }));
  }, [host, query, store]);
  const session = store.getState();
  return (
    <CommandDialog
      onOpenChange={(open) => {
        if (open) return;
        store.getState().setMenu(null);
        stage?.focus({ preventScroll: true });
      }}
      open
    >
      <CommandDialogPopup aria-label="Canvas commands">
        <Command
          items={groups.flatMap((group) => group.items.map((act) => act.id))}
          mode="none"
          onValueChange={(next) => setQuery(typeof next === "string" ? next : "")}
          value={query}
        >
          <CommandInput placeholder="Find a command" />
          <CommandPanel>
            <CommandList>
              {groups.map((group) => (
                <CommandGroup items={group.items} key={group.label}>
                  <CommandGroupLabel>{group.label}</CommandGroupLabel>
                  <CommandCollection>
                    {(act: CanvasAct) => (
                      <CommandItem
                        disabled={!act.can(session)}
                        key={act.id}
                        onClick={() => run(act)}
                        value={act.id}
                      >
                        {act.name}
                        {act.keys ? <CommandShortcut>{act.keys}</CommandShortcut> : null}
                      </CommandItem>
                    )}
                  </CommandCollection>
                </CommandGroup>
              ))}
            </CommandList>
          </CommandPanel>
        </Command>
      </CommandDialogPopup>
    </CommandDialog>
  );
}

// ── A right press ──────────────────────────────────────────────────────────────────────────────

/** The acts under a right press, in sections; Copy as HTML stands first. */
const CONTEXT_SECTIONS: ReadonlyArray<ReadonlyArray<string>> = [
  ["duplicate", "delete"],
  ["group", "ungroup", "frame-selection", "make-component", "flex-layout"],
  ["front", "forward", "backward", "back"],
  ["flip-x", "flip-y"],
  ["picture-picture", "picture-drawing", "picture-another", "picture-cutout"],
  ["zoom-selection", "ask"],
];
const SCREEN_SECTIONS: ReadonlyArray<ReadonlyArray<string>> = [
  ["delete"],
  ["align-left", "align-center", "align-right", "align-top", "align-middle", "align-bottom"],
  ["distribute-x", "distribute-y", "tidy"],
  ["zoom-selection", "ask"],
];

const NOTHING_SECTIONS: ReadonlyArray<ReadonlyArray<string>> = [["zoom-fit", "tidy", "layers"]];

function ContextMenu({
  at,
  host,
  stage,
}: {
  readonly at: { readonly x: number; readonly y: number };
  readonly host: CanvasActHost;
  readonly stage: HTMLElement | null;
}) {
  const store = useDesignSessionStore();
  const run = useRun(host, stage);
  const session = store.getState();
  const sections = (
    session.selection.kind === "screens"
      ? SCREEN_SECTIONS
      : session.selection.kind === "nodes"
        ? CONTEXT_SECTIONS
        : NOTHING_SECTIONS
  )
    .map((ids) =>
      ids.flatMap((id) => {
        const act = actById(id);
        return act && (act.offered?.(host) ?? true) && act.can(session) ? [act] : [];
      }),
    )
    .filter((acts) => acts.length > 0);
  const source = selectedSource(session);
  // The menu stands where the press was, as a point on the screen.
  const anchor = useMemo(
    () => ({
      getBoundingClientRect: () => {
        const rect = stage?.getBoundingClientRect();
        return DOMRect.fromRect({
          x: (rect?.left ?? 0) + at.x,
          y: (rect?.top ?? 0) + at.y,
          width: 0,
          height: 0,
        });
      },
    }),
    [at.x, at.y, stage],
  );
  return (
    <Menu
      onOpenChange={(open) => {
        if (!open) store.getState().setMenu(null);
      }}
      open
    >
      <MenuPopup align="start" anchor={anchor} side="bottom" sideOffset={2}>
        {source !== null ? (
          <MenuItem
            onClick={() => {
              store.getState().setMenu(null);
              void writeTextToClipboard(source);
            }}
          >
            Copy as HTML
          </MenuItem>
        ) : null}
        {sections.map((acts, index) => (
          <MenuGroupRows
            acts={acts}
            first={index === 0 && source === null}
            key={acts[0]!.id}
            onRun={run}
          />
        ))}
      </MenuPopup>
    </Menu>
  );
}

function MenuGroupRows({
  acts,
  first,
  onRun,
}: {
  readonly acts: ReadonlyArray<CanvasAct>;
  readonly first: boolean;
  readonly onRun: (act: CanvasAct) => void;
}) {
  return (
    <>
      {first ? null : <MenuSeparator />}
      {acts.map((act) => (
        <MenuItem key={act.id} onClick={() => onRun(act)}>
          {act.name}
          {act.keys ? <MenuShortcut>{act.keys}</MenuShortcut> : null}
        </MenuItem>
      ))}
    </>
  );
}
