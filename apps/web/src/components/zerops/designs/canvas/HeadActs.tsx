/**
 * What can be done with the thing in hand, under its name at the head of the properties: a
 * screen's two verbs by name (play from it, build it), a version's one solid press (keep it), the
 * offer a change just earned (the same on the screen's phone page); the rest is under More at the
 * name's end (`HeadMore`). With the column hidden the same acts are in the thing's own menu and in
 * ⌘P.
 */
import { EllipsisIcon, HammerIcon, PlayIcon, SmartphoneIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import { KeepVersion, useVersionsSelected } from "../versions/KeepVersion";
import type { PhonePageAsk } from "../versions/usePhonePage";
import { actById } from "./canvasActs";
import { Tip } from "./Tip";

export function HeadActs({
  onBuild,
  phone,
  picture,
}: {
  /** Asks the Mate for what is selected as a page of the app; absent where nothing builds. */
  readonly onBuild: (() => void) | undefined;
  readonly phone: PhonePageAsk | null;
  /** The picture press, for a picture or an empty box, where it has no seat on the name's line. */
  readonly picture?: ReactNode;
}) {
  const store = useDesignSessionStore();
  const screen = useDesignSession(
    (s) => s.selection.kind === "screens" && s.selection.screens.length === 1,
  );
  // A screen's versions are chosen first: in hand, their one act is keeping.
  const versions = useVersionsSelected();
  const play = actById("play");
  return (
    <div className="-ms-1.5 flex min-w-0 flex-wrap items-center gap-0.5 empty:hidden">
      {versions ? <KeepVersion solid /> : null}
      {screen && !versions ? (
        <>
          {play ? (
            <Tip keys={play.keys} label="Play the design from this screen">
              <Button onClick={() => play.run(store, {})} size="xs" variant="ghost">
                <PlayIcon aria-hidden />
                Play from here
              </Button>
            </Tip>
          ) : null}
          {onBuild ? (
            <Tip label="Ask for this screen as a page of the app">
              <Button onClick={onBuild} size="xs" variant="ghost">
                <HammerIcon aria-hidden />
                Build this
              </Button>
            </Tip>
          ) : null}
        </>
      ) : null}
      {picture}
      {phone?.fresh ? (
        <Button onClick={phone.ask} size="xs" variant="ghost">
          <SmartphoneIcon aria-hidden className="text-info" />
          <span className="text-info">{phone.words}</span>
        </Button>
      ) : null}
    </div>
  );
}

/**
 * The rest of what can be done with the thing in hand, at its name's end: building a part of a
 * screen as a page of the app. Nothing where there is nothing more.
 */
export function HeadMore({ onBuild }: { readonly onBuild: (() => void) | undefined }) {
  const part = useDesignSession((s) => s.selection.kind === "nodes");
  if (!part || !onBuild) return null;
  return (
    <Menu>
      <Tip label="More">
        <MenuTrigger render={<Button aria-label="More" size="icon-xs" variant="ghost" />}>
          <EllipsisIcon aria-hidden />
        </MenuTrigger>
      </Tip>
      <MenuPopup align="end" side="bottom">
        <MenuItem onClick={onBuild}>
          <HammerIcon aria-hidden />
          Build this
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
