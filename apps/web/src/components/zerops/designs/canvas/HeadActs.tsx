/**
 * What can be done with the thing in hand, at the head of the properties. On the name's line: a
 * page's Build (`HeadBuild`), the rest under More (`HeadMore`), and the offer a change just earned
 * (the same on the screen's phone page) as a sign (`PhoneSign`): it comes and goes, and a line of
 * its own would push everything under the name down each time. Under the name only what needs the
 * room (`HeadActs`): a version's one solid press (keep it), a page the canvas drew of the theme.
 * With the column hidden the same acts are in the thing's own menu and in ⌘P.
 */
import { EllipsisIcon, HammerIcon, SmartphoneIcon, SparklesIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuShortcut, MenuTrigger } from "~/components/ui/menu";

import { drawnFrom } from "@t3tools/shared/design/system";

import { dataStatesAsk } from "../asks";
import { useDesignSession, useDesignSessionStore } from "../designSession";
import { AppThemeLine, useAppTheme } from "../system/AppTheme";
import { KeepVersion, useVersionsSelected } from "../versions/KeepVersion";
import type { PhonePageAsk } from "../versions/usePhonePage";
import { actById, type CanvasActHost } from "./canvasActs";
import { useCanvasAsk, useCanvasMate } from "./canvasAsk";
import { Tip } from "./Tip";

export function HeadActs({
  picture,
}: {
  /** The picture press, for a picture or an empty box, where it has no seat on the name's line. */
  readonly picture?: ReactNode;
}) {
  const store = useDesignSessionStore();
  // A page the canvas drew of the design's own theme or components is no page to build: what it has
  // to do is bring the app's values and the design's together.
  // The component whose states it shows, `""` for a page of the system, null for any other screen.
  const drawn = useDesignSession((s) => {
    if (s.selection.kind !== "screens" || s.selection.screens.length !== 1) return null;
    const text = s.files.get(s.selection.screens[0]!)?.text;
    const from = text === undefined ? null : drawnFrom(text);
    return from === null ? null : (from.of ?? "");
  });
  const appTheme = useAppTheme();
  const ask = useCanvasAsk();
  const mate = useCanvasMate();
  const mayEdit = useDesignSession((s) => s.mayEdit);
  // A screen's versions are chosen first: in hand, their one act is keeping.
  const versions = useVersionsSelected();
  return (
    <div className="-ms-1.5 flex min-w-0 flex-wrap items-center gap-0.5 empty:hidden">
      {versions ? <KeepVersion solid /> : null}
      {drawn === "" ? (
        // Under the head's own left edge, which its quiet presses hang past.
        <span className="ms-1.5 flex min-w-0 flex-1">
          <AppThemeLine read={appTheme} />
        </span>
      ) : null}
      {/* What a class can force stands on the page; what needs data is the Mate's to draw. */}
      {drawn && ask && mayEdit ? (
        <Tip label={`${mate} draws the states that need data as choices of the component`}>
          <Button
            onClick={() =>
              ask(dataStatesAsk({ design: store.getState().path, name: drawn }), { send: true })
            }
            size="xs"
            variant="ghost"
          >
            <SparklesIcon aria-hidden />
            {`Ask ${mate} for loading, empty, error`}
          </Button>
        </Tip>
      ) : null}
      {picture}
    </div>
  );
}

/**
 * One page in hand, at its name's end: the Mate asked for it as a page of the app. It is played by
 * the canvas's own Play, which starts at the page in hand.
 */
export function HeadBuild({
  onBuild,
}: {
  /** Asks the Mate for what is selected as a page of the app; absent where nothing builds. */
  readonly onBuild: (() => void) | undefined;
}) {
  const mate = useCanvasMate();
  const versions = useVersionsSelected();
  const page = useDesignSession((s) => {
    if (s.selection.kind !== "screens" || s.selection.screens.length !== 1) return false;
    const text = s.files.get(s.selection.screens[0]!)?.text;
    return text !== undefined && drawnFrom(text) === null;
  });
  if (!page || versions || onBuild === undefined) return null;
  return (
    <Tip label={`Ask ${mate} for this as a page of the app`} side="bottom">
      <Button aria-label="Build this" onClick={onBuild} size="xs" variant="ghost">
        <HammerIcon aria-hidden />
        Build
      </Button>
    </Tip>
  );
}

/**
 * The offer the person's own change just earned, the same on the screen's phone page: one sign on
 * the name's line, named in full to a reader and under the pointer.
 */
export function PhoneSign({ phone }: { readonly phone: PhonePageAsk | null }) {
  if (!phone?.fresh) return null;
  return (
    <Tip label={phone.words}>
      <Button aria-label={phone.words} onClick={phone.ask} size="icon-xs" variant="ghost">
        <SmartphoneIcon aria-hidden className="text-info" />
      </Button>
    </Tip>
  );
}

/** What the head's dots offer first, by what is in hand: nothing chosen is the design itself. */
const MORE_OF = {
  none: [
    "design-bring-file",
    "design-rename",
    "design-duplicate",
    "design-copy",
    "design-download",
    "design-delete",
  ],
  screens: ["duplicate", "rename", "delete"],
  nodes: ["duplicate", "make-component"],
} as const;

/**
 * The rest of what can be done with the thing in hand, at its name's end: the design itself, a
 * page or a part of one duplicated, renamed, deleted or made a component, as their right press and
 * keys do, and building a part of a screen as a page of the app. Nothing where there is nothing
 * more.
 */
export function HeadMore({
  designAct,
  onBuild,
}: {
  readonly designAct: CanvasActHost["designAct"];
  readonly onBuild: (() => void) | undefined;
}) {
  const store = useDesignSessionStore();
  const part = useDesignSession((s) => s.selection.kind === "nodes");
  const host = { designAct };
  const offered = useDesignSession((s) =>
    MORE_OF[s.selection.kind]
      .filter((id) => {
        const act = actById(id);
        return act !== undefined && act.offered?.(host, s) !== false && act.can(s);
      })
      .join(" "),
  );
  const builds = part && onBuild !== undefined;
  if (offered === "" && !builds) return null;
  return (
    <Menu>
      <Tip label="More">
        <MenuTrigger render={<Button aria-label="More" size="icon-xs" variant="ghost" />}>
          <EllipsisIcon aria-hidden />
        </MenuTrigger>
      </Tip>
      <MenuPopup align="end" side="bottom">
        {offered
          .split(" ")
          .flatMap((id) => actById(id) ?? [])
          .map((act) => (
            <MenuItem
              key={act.id}
              onClick={() => act.run(store, host)}
              {...(act.id.endsWith("delete") ? { variant: "destructive" as const } : {})}
            >
              {act.name}
              {act.keys ? <MenuShortcut>{act.keys}</MenuShortcut> : null}
            </MenuItem>
          ))}
        {builds ? <MenuItem onClick={onBuild}>Build this</MenuItem> : null}
      </MenuPopup>
    </Menu>
  );
}
