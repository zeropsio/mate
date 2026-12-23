/**
 * What a turn drew, under its reply: for each of the Mate's designs it wrote or looked at, one quiet
 * row of its screens as they stand now, with the design's name. A press opens the Design tab on that
 * design with its first screen in view. Only for a person who draws designs (the Labs switch).
 */
import type { DesignText } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";
import { screenWords } from "@t3tools/client-runtime/zerops/designLooks";
import { ShapesIcon } from "lucide-react";
import { createContext, use, useMemo, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { useRightPanelStore } from "~/rightPanelStore";

import { useDesignList, useDesignSource } from "../panel/designData";
import { assetUrlOf, designScreens } from "../panel/designFiles";
import { useDesignReveal } from "../panel/designReveal";
import { useDesignOn } from "../panel/useDesignOn";
import { ScreenPicture } from "../panel/ScreenPicture";
import { turnDesigns, type TurnDesign } from "./turnDesigns.logic";
import type { TurnThread } from "./turnThread";

/** At most this many screens stand in a row; then how many more. */
const ROW_SCREENS = 4;
/** A screen's tile: the reply's main thing, a desktop's up to 256 wide, a phone's in its own shape. */
const TILE_HEIGHT = 160;
const TILE_WIDE = 256;

/**
 * The Mate's designs and their files as a flow gives them, where they are not read from the Mate
 * (a harness), as `TurnReport`'s `facts` and `files` are.
 */
export interface GivenDesigns {
  readonly designs: ReadonlyArray<{ readonly path: string; readonly name: string }>;
  readonly files: Readonly<Record<string, ReadonlyMap<string, DesignText>>>;
}
const GivenDesignsContext = createContext<GivenDesigns | null>(null);

export function GivenDesignsProvider(props: {
  readonly value: GivenDesigns;
  readonly children: ReactNode;
}) {
  return <GivenDesignsContext value={props.value}>{props.children}</GivenDesignsContext>;
}

export function TurnDesigns(props: {
  readonly threadRef: TurnThread;
  readonly wrote: ReadonlyArray<string>;
  readonly looked: ReadonlyArray<string>;
}) {
  if (!useDesignOn() || (props.wrote.length === 0 && props.looked.length === 0)) return null;
  return <TurnDesignRows {...props} />;
}

function TurnDesignRows(props: {
  readonly threadRef: TurnThread;
  readonly wrote: ReadonlyArray<string>;
  readonly looked: ReadonlyArray<string>;
}) {
  const given = use(GivenDesignsContext);
  const list = useDesignList(props.threadRef.environmentId);
  const known = given?.designs ?? (list.state === "known" ? list.designs : null);
  const designs = useMemo(
    () =>
      known === null
        ? []
        : turnDesigns({ designs: known, wrote: props.wrote, looked: props.looked }),
    [known, props.looked, props.wrote],
  );
  if (designs.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-4" data-turn-designs>
      {designs.map((design) => (
        <DesignRow design={design} key={design.path} threadRef={props.threadRef} />
      ))}
    </div>
  );
}

function DesignRow({
  design,
  threadRef,
}: {
  readonly design: TurnDesign;
  readonly threadRef: TurnThread;
}) {
  const given = use(GivenDesignsContext);
  const source = useDesignSource(threadRef.environmentId, design.path);
  return (
    <TurnDesignRow
      assets={source?.assets ?? NO_ASSETS}
      files={given?.files[design.path] ?? source?.files ?? NO_FILES}
      name={design.name}
      onOpen={(screen) => {
        useRightPanelStore.getState().openDesign(threadRef, design.path, design.name);
        useDesignReveal.getState().show({ design: design.path, file: screen, lines: null });
      }}
      screens={design.screens}
    />
  );
}

const NO_FILES: ReadonlyMap<string, DesignText> = new Map();
const NO_ASSETS: ReadonlyMap<string, { readonly url: string }> = new Map();

/**
 * One design's row as a reply shows it: its name, then its screens as they stand, at most four, the
 * last saying how many more. One press opens the design on its first screen.
 */
export function TurnDesignRow(props: {
  readonly name: string;
  readonly screens: ReadonlyArray<string>;
  /** The design's files as they stand; empty while they are read. */
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, { readonly url: string }>;
  /** Opens the design with this screen in view; the design's own name opens it on the first. */
  readonly onOpen: (screen: string) => void;
}) {
  const { files } = props;
  const inputs = useMemo(() => designScreens(files), [files]);
  const assetUrl = useMemo(() => assetUrlOf(props.assets), [props.assets]);
  // While the design is read, every screen holds its tile: the row never changes height.
  const shown = props.screens.filter((screen) => files.size === 0 || files.has(screen));
  const tiles = shown.slice(0, ROW_SCREENS);
  const more = shown.length - tiles.length;
  if (shown.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <InlineButton
        className="self-start"
        onClick={() => props.onOpen(shown[0]!)}
        title={`Open ${props.name} in the Design tab`}
        tone="plain"
      >
        <ShapesIcon aria-hidden="true" />
        {props.name}
      </InlineButton>
      <div className="-mx-1 flex min-w-0 gap-3 overflow-x-auto px-1 pb-1">
        {tiles.map((screen) => {
          const text = files.get(screen)?.text;
          const head = text === undefined ? null : readScreen(text).head;
          const phone = (head?.width ?? 1440) < 900;
          const width = phone ? Math.round((TILE_HEIGHT * 9) / 19) : TILE_WIDE;
          const title = head?.title ?? screenWords(screen);
          return (
            <Button
              aria-label={`${title}: show it on the canvas`}
              className="flex-none"
              key={screen}
              onClick={() => props.onOpen(screen)}
              variant="bare"
            >
              <span className="flex flex-col items-start gap-1.5" style={{ width }}>
                <PictureFrame size="control" style={{ height: TILE_HEIGHT, width }}>
                  {text === undefined ? null : (
                    <ScreenPicture
                      assetUrl={assetUrl}
                      className="size-full"
                      parts={inputs.parts}
                      text={text}
                      theme={inputs.theme}
                      title={title}
                    />
                  )}
                </PictureFrame>
                <Text className="max-w-full" truncate variant="meta">
                  {title}
                </Text>
              </span>
            </Button>
          );
        })}
        {more > 0 ? (
          <Button
            aria-label={`${props.name}: ${String(more)} more screens`}
            className="flex-none"
            onClick={() => props.onOpen(shown[ROW_SCREENS]!)}
            variant="bare"
          >
            <PictureFrame size="control" style={{ height: TILE_HEIGHT, width: 72 }}>
              <span className="flex size-full items-center justify-center text-body font-medium tabular-nums text-muted-foreground">
                +{more}
              </span>
            </PictureFrame>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
