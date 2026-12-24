/**
 * The canvas's two menus over one list of acts (`canvasActs.ts`): the command list ⌘P opens, every
 * act with its key, found by its name; and the menu a right press opens where it was pressed, the
 * acts on what is selected, Copy as first.
 */
import { memo, useMemo, useState } from "react";

import { AutocompleteEmpty } from "~/components/ui/autocomplete";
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
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "~/components/ui/menu";

import { nextPageName } from "@t3tools/shared/design/format";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import { COPY_ACT_IDS } from "../io/exportActs";
import { actById, CANVAS_ACTS, type CanvasAct, type CanvasActHost } from "./canvasActs";
import { ShortcutSheet } from "./ShortcutSheet";

export const CanvasMenus = memo(function CanvasMenus({
  host,
  stage,
}: {
  readonly host: CanvasActHost;
  readonly stage: HTMLElement | null;
}) {
  const menu = useDesignSession((s) => s.menu);
  if (menu?.kind === "commands") return <CommandList_ host={host} stage={stage} />;
  if (menu?.kind === "shortcuts") return <ShortcutSheet host={host} stage={stage} />;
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
        (act.offered?.(host, session) ?? true) &&
        (words === "" || `${act.name} ${act.words ?? ""}`.toLowerCase().includes(words)),
    );
    const byGroup = new Map<string, CanvasAct[]>();
    for (const act of found) byGroup.set(act.group, [...(byGroup.get(act.group) ?? []), act]);
    return [...byGroup].map(([label, acts]) => ({
      label,
      items: acts.toSorted((a, b) => Number(b.can(session)) - Number(a.can(session))),
    }));
  }, [host, query, store]);
  // Pages are found by their names too: one goes there.
  const pages = useMemo(() => {
    const words = query.trim().toLowerCase();
    if (words === "") return [];
    const state = store.getState();
    return state.screens.flatMap((file) => {
      const name = state.screenName(file);
      return name.toLowerCase().includes(words) ? [{ id: `page:${file}`, file, name }] : [];
    });
  }, [query, store]);
  const goTo = (file: string) => {
    const state = store.getState();
    state.setMenu(null);
    state.select({ kind: "screens", screens: [file] });
    state.showScreen(file);
    stage?.focus({ preventScroll: true });
  };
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
          items={[
            ...pages.map((page) => page.id),
            ...groups.flatMap((group) => group.items.map((act) => act.id)),
          ]}
          mode="none"
          onValueChange={(next) => setQuery(typeof next === "string" ? next : "")}
          value={query}
        >
          <CommandInput placeholder="Find a command" />
          <CommandPanel>
            <AutocompleteEmpty>No command or page matches.</AutocompleteEmpty>
            <CommandList>
              {pages.length > 0 ? (
                <CommandGroup items={pages}>
                  <CommandGroupLabel>Pages</CommandGroupLabel>
                  <CommandCollection>
                    {(page: (typeof pages)[number]) => (
                      <CommandItem key={page.id} onClick={() => goTo(page.file)} value={page.id}>
                        {page.name}
                      </CommandItem>
                    )}
                  </CommandCollection>
                </CommandGroup>
              ) : null}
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

/** The acts under a right press, in sections: the first few stand on top, the rest under More. */
const CONTEXT_SECTIONS: ReadonlyArray<ReadonlyArray<string>> = [
  ["edit-words", "words-everywhere"],
  ["duplicate", "delete"],
  ["rename", "hide", "lock"],
  ["group", "ungroup", "frame-selection", "make-component", "combine-variants", "flex-layout"],
  ["reset-inner", "reset-instance"],
  ["mask-make", "mask-release"],
  ["front", "forward", "backward", "back", "place-freely"],
  ["flip-x", "flip-y"],
  ["picture-picture", "picture-drawing", "picture-another", "picture-cutout"],
  ["picture-crop", "picture-shapes"],
  ["library-take-in"],
  ["zoom-selection", "ask"],
];
/**
 * What a right press offers first, the things everybody knows; everything else waits under More.
 * Of these, those the selection allows, in this order. Combining stands among them: it is offered
 * only where several components are chosen, and then it is what they were chosen for.
 */
const FIRST_ACTS: ReadonlyArray<string> = [
  "edit-words",
  "words-everywhere",
  "duplicate",
  "delete",
  "rename",
  "group",
  "combine-variants",
  "play",
  "ask",
];
const FIRST_COUNT = 5;
/** Joining shapes, on top whenever the selection can be joined or is a joined shape. */
const JOIN_ACTS: ReadonlyArray<string> = [
  "join-unite",
  "join-subtract",
  "join-intersect",
  "join-exclude",
  "flatten",
  "separate",
];

const SCREEN_SECTIONS: ReadonlyArray<ReadonlyArray<string>> = [
  ["duplicate", "rename", "delete"],
  ["combine-variants"],
  ["align-left", "align-center", "align-right", "align-top", "align-middle", "align-bottom"],
  ["distribute-x", "distribute-y", "tidy"],
  ["play", "present"],
  ["open-file", "copy-link"],
  ["zoom-selection", "ask"],
];

const NOTHING_SECTIONS: ReadonlyArray<ReadonlyArray<string>> = [
  ["new-screen", "new-page", "design-duplicate"],
  ["zoom-fit", "tidy", "layers"],
];

/** The selected screens onto another page of the design, or a new one. */
function MoveToPage({ screens }: { readonly screens: ReadonlyArray<string> }) {
  const store = useDesignSessionStore();
  const session = store.getState();
  const pages = session.manifest.pages;
  const shown = session.page ?? pages[0]?.name ?? null;
  const others = pages.filter((page) => page.name !== shown);
  return (
    <>
      <MenuSeparator />
      <MenuSub>
        <MenuSubTrigger>Move to canvas</MenuSubTrigger>
        <MenuSubPopup>
          {others.map((page) => (
            <MenuItem key={page.name} onClick={() => session.moveToPage(screens, page.name)}>
              {page.name}
            </MenuItem>
          ))}
          <MenuItem onClick={() => session.moveToPage(screens, nextPageName(pages))}>
            New canvas
          </MenuItem>
        </MenuSubPopup>
      </MenuSub>
    </>
  );
}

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
        return act && (act.offered?.(host, session) ?? true) && act.can(session) ? [act] : [];
      }),
    )
    .filter((acts) => acts.length > 0);
  const offered = new Set(sections.flat().map((act) => act.id));
  const first = FIRST_ACTS.filter((id) => offered.has(id))
    .slice(0, FIRST_COUNT)
    .map((id) => actById(id)!);
  const firstIds = new Set(first.map((act) => act.id));
  const more = sections
    .map((acts) => acts.filter((act) => !firstIds.has(act.id)))
    .filter((acts) => acts.length > 0);
  // Shapes taken together, or a joined shape: the ways of joining stand on top, in a row of
  // their own, as Flatten and Separate do for a joined shape.
  const joins = JOIN_ACTS.flatMap((id) => {
    const act = actById(id);
    return act && (act.offered?.(host, session) ?? true) && act.can(session) ? [act] : [];
  });
  const copies = COPY_ACT_IDS.flatMap((id) => {
    const act = actById(id);
    return act && act.can(session) ? [act] : [];
  });
  const anchorPoint = {
    x: (stage?.getBoundingClientRect().left ?? 0) + at.x,
    y: (stage?.getBoundingClientRect().top ?? 0) + at.y,
  };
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
      {/*
       * A menu takes its place among menus from its trigger: without one, its submenus open as
       * its siblings and close it (Base UI). This one stands where the press was, unseen.
       */}
      <MenuTrigger
        nativeButton={false}
        render={
          <span
            aria-hidden
            className="pointer-events-none fixed size-0"
            style={{ left: anchorPoint.x, top: anchorPoint.y }}
          />
        }
      />
      {/* Its act says where the keys go (`useRun`, a name field that opens): closing gives no
          focus back over it. */}
      <MenuPopup align="start" anchor={anchor} finalFocus={false} side="bottom" sideOffset={2}>
        {first.length > 0 ? <MenuGroupRows acts={first} first onRun={run} /> : null}
        {joins.length > 0 ? (
          <MenuGroupRows acts={joins} first={first.length === 0} onRun={run} />
        ) : null}
        {/* With no first commands (nothing chosen, the empty canvas) the rest stand in the open:
            never a lone "More". */}
        {first.length === 0
          ? more.map((acts, index) => (
              <MenuGroupRows acts={acts} first={index === 0} key={acts[0]!.id} onRun={run} />
            ))
          : null}
        {first.length > 0 && (more.length > 0 || copies.length > 0) ? (
          <>
            {first.length > 0 ? <MenuSeparator /> : null}
            <MenuSub>
              <MenuSubTrigger>More</MenuSubTrigger>
              <MenuSubPopup>
                {copies.length > 0 ? (
                  <MenuSub>
                    <MenuSubTrigger>Copy as</MenuSubTrigger>
                    <MenuSubPopup>
                      {copies.map((act) => (
                        <MenuItem key={act.id} onClick={() => run(act)}>
                          {act.name.replace(/^Copy as /u, "")}
                        </MenuItem>
                      ))}
                    </MenuSubPopup>
                  </MenuSub>
                ) : null}
                {more.map((acts, index) => (
                  <MenuGroupRows
                    acts={acts}
                    first={index === 0 && copies.length === 0}
                    key={acts[0]!.id}
                    onRun={run}
                  />
                ))}
              </MenuSubPopup>
            </MenuSub>
          </>
        ) : null}
        {session.selection.kind === "screens" && session.mayEdit ? (
          <MoveToPage screens={session.selection.screens} />
        ) : null}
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
