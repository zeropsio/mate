/**
 * What the selection's bar offers after the column's own controls: a screen's two verbs by name
 * (play from it, build it), the way into everything else about the thing (the properties column,
 * building a part of a screen), and at the very end the offer a change just earned: the same on
 * the screen's phone page.
 */
import { EllipsisIcon, HammerIcon, PlayIcon, SmartphoneIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuShortcut, MenuTrigger } from "~/components/ui/menu";
import { Separator } from "~/components/ui/separator";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import type { PhonePageAsk } from "../versions/usePhonePage";
import { actById } from "./canvasActs";
import { Tip } from "./Tip";

export function BarActs({
  onBuild,
  onProperties,
  phone,
  picture,
}: {
  /** Asks the Mate for what is selected as a page of the app; absent where nothing builds. */
  readonly onBuild: (() => void) | undefined;
  /** Opens the properties column: the bar's own controls, continued. */
  readonly onProperties: (() => void) | undefined;
  readonly phone: PhonePageAsk | null;
  /** The picture press, for a picture or an empty box. */
  readonly picture: ReactNode;
}) {
  const store = useDesignSessionStore();
  const screen = useDesignSession(
    (s) => s.selection.kind === "screens" && s.selection.screens.length === 1,
  );
  const part = useDesignSession((s) => s.selection.kind === "nodes");
  const play = actById("play");
  const properties = actById("properties");
  return (
    <>
      {screen ? (
        <>
          <Separator className="mx-1 h-4" orientation="vertical" />
          {play ? (
            <Tip keys={play.keys} label="Play from here">
              <Button
                aria-label="Play from here"
                onClick={() => play.run(store, {})}
                size="xs"
                variant="ghost"
              >
                <PlayIcon aria-hidden />
                <span className="@max-3xl:hidden">Play from here</span>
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
      {onProperties || (part && onBuild) ? (
        <Menu>
          <Tip label="More">
            <MenuTrigger render={<Button aria-label="More" size="icon-sm" variant="ghost" />}>
              <EllipsisIcon aria-hidden />
            </MenuTrigger>
          </Tip>
          <MenuPopup align="end" side="top">
            {onProperties ? (
              <MenuItem onClick={onProperties}>
                All properties
                {properties?.keys ? <MenuShortcut>{properties.keys}</MenuShortcut> : null}
              </MenuItem>
            ) : null}
            {part && onBuild ? (
              <MenuItem onClick={onBuild}>
                <HammerIcon aria-hidden />
                Build this
              </MenuItem>
            ) : null}
          </MenuPopup>
        </Menu>
      ) : null}
      {phone?.fresh ? (
        <span className="flex animate-arrive items-center motion-reduce:animate-none">
          <Separator className="mx-1 h-4" orientation="vertical" />
          <Button onClick={phone.ask} size="xs" variant="ghost">
            <SmartphoneIcon aria-hidden className="text-info" />
            <span className="text-info @max-4xl:hidden">{phone.words}</span>
            <span className="text-info @4xl:hidden">{phone.short}</span>
          </Button>
        </span>
      ) : null}
    </>
  );
}
