/**
 * The Design tab as it stands, drawn from its inputs alone: the way in (no design yet, the styles to
 * start from, the project's designs) or one design open with its canvas. `DesignPanel` gives it the
 * Mate's data; the kit's flow gives it fixtures.
 */
import type { DesignListView } from "@t3tools/client-runtime/zerops/designList";
import { countWords } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";
import {
  ChevronLeftIcon,
  MessageSquareTextIcon,
  PaletteIcon,
  PlusIcon,
  ShapesIcon,
  SquareDashedIcon,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { Input } from "~/components/ui/input";
import { Loading } from "~/components/ui/loading";
import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { prefersReducedMotion } from "~/lib/reducedMotion";

import type { DesignSource } from "../source";
import { ScreenPicture } from "./ScreenPicture";
import { StylePicker, type PickedStyle } from "./StylePicker";

export type { DesignListView };

/** How a new design starts: a style's theme and sample, words for the Mate, or a blank screen. */
export type DesignStart = {
  readonly name: string;
} & (
  | { readonly kind: "style"; readonly style: string }
  | { readonly kind: "words" }
  | { readonly kind: "empty" }
);

/** The way in's own pages: where to start, and the styles. */
export type DesignWayIn = "list" | "start" | "styles";

type ListedDesign = Extract<DesignListView, { readonly state: "known" }>["designs"][number];

export interface DesignPanelViewProps {
  readonly mate: string;
  readonly list: DesignListView;
  /** The design this tab holds; null: the way in. */
  readonly open: DesignSource | null;
  readonly wayIn: DesignWayIn;
  readonly onWayIn: (page: DesignWayIn) => void;
  readonly onOpen: (path: string) => void;
  /** Answers why it could not, or null once the design stands. */
  readonly onStart: (start: DesignStart) => Promise<string | null>;
  /** The open design's canvas. */
  readonly canvas: ReactNode;
  /** Moves a design found elsewhere into the project; answers why it could not, or null once there. */
  readonly onMove: (path: string) => Promise<string | null>;
  /** The faces of whoever drew a design last. */
  readonly drawers: (design: ListedDesign) => ReactNode;
  /** A design's first screens, small, for its card in the list. */
  readonly picture: (path: string) => ReactNode;
  readonly now: number;
}

export function DesignPanelView(props: DesignPanelViewProps) {
  const root = useRef<HTMLDivElement>(null);
  // The style picked, growing from its card into the room its design's canvas takes.
  const [grown, setGrown] = useState<GrownStyle | null>(null);
  const grow = (picked: PickedStyle | null) => {
    const room = root.current?.getBoundingClientRect();
    if (picked === null || room === undefined) return setGrown(null);
    setGrown({
      picked,
      from: {
        x: picked.from.x - room.x,
        y: picked.from.y - room.y,
        width: picked.from.width,
        height: picked.from.height,
      },
      room: { width: room.width, height: room.height },
    });
  };
  // The canvas stands under it once its design is read: then the picture gives way.
  const stands = props.open !== null && props.open.state !== "reading";
  return (
    <div className="relative flex min-h-0 flex-1 flex-col" ref={root}>
      {props.open !== null ? (
        <OpenDesign {...props} source={props.open} />
      ) : (
        <div className="@container flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-5 pb-4">
          <WayIn {...props} onGrow={grow} />
        </div>
      )}
      {grown === null ? null : (
        <StyleGrowing grown={grown} leaving={stands} onGone={() => setGrown(null)} />
      )}
    </div>
  );
}

/** How long a started design may take to open before its grown picture gives the wall back. */
const STANDS_WITHIN_MS = 8000;

interface GrownStyle {
  readonly picked: PickedStyle;
  /** Its card's picture and the panel's room, in the panel's own pixels. */
  readonly from: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly room: { readonly width: number; readonly height: number };
}

const NO_PARTS: ReadonlyMap<string, string> = new Map();
const NO_ASSETS = () => null;

/**
 * A picked style's picture grows from its card to where its first screen will stand, on the
 * canvas's ground, and holds there while the Mate writes the design; the canvas then stands under
 * it and it fades. A spinner waits where the canvas's bar will be.
 */
function StyleGrowing(props: {
  readonly grown: GrownStyle;
  readonly leaving: boolean;
  readonly onGone: () => void;
}) {
  const { picked, from, room } = props.grown;
  const layer = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  // Where a first fit puts a screen: the room less its margin, as wide as it goes.
  const pad = Math.min(96, Math.max(24, Math.min(room.width, room.height) * 0.08));
  const width = Math.min(room.width - pad * 2, ((room.height - pad * 2 - 48) * 16) / 10);
  const height = (width * 10) / 16;
  const left = (room.width - width) / 2;
  const top = Math.max(pad, (room.height - 48 - height) / 2);
  // It grows once its picture has drawn, so the card is seen to leave its place: until then the
  // wall stands as it was. A picture that takes long grows empty rather than hold the press.
  const [drawn, setDrawn] = useState(picked.body === null);
  useEffect(() => {
    if (drawn) return;
    const timer = setTimeout(() => setDrawn(true), 450);
    return () => clearTimeout(timer);
  }, [drawn]);
  useLayoutEffect(() => {
    if (!drawn || prefersReducedMotion()) return;
    const timing = { duration: 260, easing: "cubic-bezier(0.23, 1, 0.32, 1)" };
    ground.current?.animate([{ opacity: 0 }, { opacity: 1 }], timing);
    picture.current?.animate(
      [
        {
          transform: `translate(${from.x - left}px, ${from.y - top}px) scale(${from.width / width})`,
        },
        { transform: "none" },
      ],
      timing,
    );
    // Once, as it starts to grow.
  }, [drawn]); // eslint-disable-line react-hooks/exhaustive-deps
  const { leaving, onGone } = props;
  useEffect(() => {
    if (!leaving) return;
    const element = layer.current;
    if (element === null || prefersReducedMotion()) return onGone();
    const fade = element.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 200,
      easing: "ease-out",
      fill: "forwards",
    });
    fade.onfinish = onGone;
    return () => fade.cancel();
  }, [leaving, onGone]);
  return (
    <div
      aria-busy="true"
      aria-label={`Starting from ${picked.name}`}
      className={`absolute inset-0 z-10 overflow-hidden ${drawn ? "" : "invisible"}`}
      ref={layer}
      role="status"
    >
      <div className="absolute inset-0 bg-muted" ref={ground} />
      <div
        className="absolute origin-top-left overflow-hidden shadow-lg/8 ring-1 ring-foreground/10"
        ref={picture}
        style={{ left, top, width, height }}
      >
        {picked.body === null ? null : (
          <ScreenPicture
            assetUrl={NO_ASSETS}
            className="size-full"
            onDrawn={() => setDrawn(true)}
            parts={NO_PARTS}
            text={picked.body.sample}
            theme={picked.body.theme}
            title={picked.name}
          />
        )}
      </div>
      <div className="absolute inset-x-0 bottom-3 flex justify-center">
        <Toolbar aria-label="Starting" size="stage">
          <span className="grid size-7 place-items-center">
            <Spinner aria-label={`Starting from ${picked.name}`} />
          </span>
        </Toolbar>
      </div>
    </div>
  );
}

function WayIn(
  props: DesignPanelViewProps & { readonly onGrow: (picked: PickedStyle | null) => void },
) {
  const { list } = props;
  const [name, setName] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  if (list.state === "reading") return <Loading count={2} label="The designs" shape="cards" />;
  if (list.state === "failed") {
    return <Failure cause="The project's designs could not be read." details={list.message} />;
  }
  // Said where it was pressed: a write that could not reach the Mate fails at once.
  const start = (
    begin:
      | { readonly kind: "words" | "empty" }
      | { readonly kind: "style"; readonly style: string },
  ) => {
    if (list.home === null) return;
    setStarting(true);
    setFailure(null);
    void props.onStart({ ...begin, name: name.trim() }).then((why) => {
      setStarting(false);
      setFailure(why);
      // It could not start: the grown picture goes, and why is said over the wall.
      if (why !== null) props.onGrow(null);
      else setTimeout(() => props.onGrow(null), STANDS_WITHIN_MS);
    });
  };
  const said = failure === null ? null : <Failure cause={failure} />;
  const none = list.designs.length === 0 && list.elsewhere.length === 0;
  const page = none && props.wayIn === "list" ? "start" : props.wayIn;
  const back = none ? undefined : () => props.onWayIn("list");
  if (page === "styles") {
    return (
      <>
        <PageHead back={() => props.onWayIn("start")} backLabel="Start" title="Pick a style" />
        {said}
        <StylePicker
          disabled={starting || list.home === null}
          onPick={(picked) => {
            props.onGrow(picked);
            start({ kind: "style", style: picked.id });
          }}
        />
      </>
    );
  }
  if (page === "start") {
    return (
      <>
        {back === undefined ? null : (
          <PageHead back={back} backLabel="Designs" title="New design" />
        )}
        <StartDesign
          first={none}
          kept={list.home !== null}
          mate={props.mate}
          name={name}
          onName={setName}
          onStart={start}
          onStyles={() => props.onWayIn("styles")}
          said={said}
          starting={starting}
        />
      </>
    );
  }
  return (
    <>
      <header className="flex items-center gap-3">
        <Text className="flex-1" render={<h2 />} variant="heading">
          Designs
        </Text>
        <Button onClick={() => props.onWayIn("start")} size="sm" variant="secondary">
          <PlusIcon aria-hidden="true" />
          New design
        </Button>
      </header>
      {list.designs.length === 0 ? null : (
        <div className="grid grid-cols-1 gap-3 @md:grid-cols-2">
          {list.designs.map((design) => (
            <DesignCard
              design={design}
              drawers={props.drawers(design)}
              key={design.path}
              now={props.now}
              onOpen={() => props.onOpen(design.path)}
              picture={props.picture(design.path)}
            />
          ))}
        </div>
      )}
      {list.elsewhere.length === 0 ? null : (
        <section className="flex flex-col gap-3">
          <Text render={<h3 />} variant="label">
            {`Only with ${props.mate}`}
          </Text>
          <div className="grid grid-cols-1 gap-3 @md:grid-cols-2">
            {list.elsewhere.map((design) => (
              <ElsewhereCard
                design={design}
                key={design.path}
                onMove={() => props.onMove(design.path)}
                onOpen={() => props.onOpen(design.path)}
                picture={props.picture(design.path)}
              />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function PageHead(props: {
  readonly back: () => void;
  readonly backLabel: string;
  readonly title: string;
}) {
  return (
    <header className="-ml-2 flex items-center gap-2">
      <Button onClick={props.back} size="sm" variant="ghost">
        <ChevronLeftIcon aria-hidden="true" />
        {props.backLabel}
      </Button>
      <Text render={<h2 />} variant="heading">
        {props.title}
      </Text>
    </header>
  );
}

function StartDesign(props: {
  readonly mate: string;
  readonly first: boolean;
  readonly name: string;
  readonly onName: (name: string) => void;
  /** The Mate's server keeps designs in the project; an older one has nowhere for a new one. */
  readonly kept: boolean;
  readonly onStart: (begin: { readonly kind: "words" | "empty" }) => void;
  readonly onStyles: () => void;
  readonly starting: boolean;
  readonly said: ReactNode;
}) {
  const nameId = useId();
  const blocked = props.starting || !props.kept;
  return (
    <Card size="md" variant="well">
      <div className="flex flex-col gap-5 py-1">
        {props.first ? (
          <header className="flex items-center gap-3">
            <LogoTile>
              <ShapesIcon />
            </LogoTile>
            <div className="flex min-w-0 flex-col">
              <Text render={<h2 />} variant="headline">
                {`Draw screens with ${props.mate}`}
              </Text>
              <Text render={<p />} variant="description">
                {props.kept
                  ? "They are the project's: every Mate in it sees them."
                  : `Update ${props.mate} to draw here.`}
              </Text>
            </div>
          </header>
        ) : null}
        <div className="flex gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Text render={<label htmlFor={nameId} />} variant="label">
              Name
            </Text>
            <Input
              id={nameId}
              onChange={(event) => props.onName(event.target.value)}
              placeholder="Checkout"
              value={props.name}
            />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 @lg:grid-cols-3">
          <StartTile
            disabled={blocked}
            icon={<PaletteIcon />}
            line="See each one live."
            onClick={props.onStyles}
            title="From a style"
          />
          <StartTile
            disabled={blocked}
            icon={<MessageSquareTextIcon />}
            line={`Say what it shows; ${props.mate} draws it.`}
            onClick={() => props.onStart({ kind: "words" })}
            title="From words"
          />
          <StartTile
            disabled={blocked}
            icon={<SquareDashedIcon />}
            line="One blank screen."
            onClick={() => props.onStart({ kind: "empty" })}
            title="Empty"
          />
        </div>
        {props.said}
      </div>
    </Card>
  );
}

function StartTile(props: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly line: string;
  readonly disabled: boolean;
  readonly onClick: () => void;
}) {
  return (
    <Card>
      <Row
        className="@lg:flex-col"
        lead={<LogoTile>{props.icon}</LogoTile>}
        line={props.line}
        lineWraps
        onClick={props.onClick}
        pressable
        render={<button disabled={props.disabled} type="button" />}
        title={props.title}
      />
    </Card>
  );
}

/** A design only this Mate has: it opens as any, and one press makes it the project's. */
function ElsewhereCard(props: {
  readonly design: ListedDesign;
  readonly picture: ReactNode;
  readonly onOpen: () => void;
  readonly onMove: () => Promise<string | null>;
}) {
  const { design } = props;
  const [moving, setMoving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const move = () => {
    setMoving(true);
    setFailure(null);
    void props.onMove().then((why) => {
      setMoving(false);
      setFailure(why);
    });
  };
  return (
    <Card className="overflow-hidden">
      <Button aria-label={`Open ${design.name}`} onClick={props.onOpen} variant="bare">
        <span className="block aspect-[16/10] w-full border-b bg-foreground/4">
          {props.picture}
        </span>
      </Button>
      <Row
        control={
          <Button aria-busy={moving} disabled={moving} onClick={move} size="sm" variant="secondary">
            {moving ? <Spinner size="xs" /> : null}
            Move to the project
          </Button>
        }
        line={countWords(design.screens, "screen")}
        title={design.name}
      />
      {failure === null ? null : <Failure cause={failure} />}
    </Card>
  );
}

function DesignCard(props: {
  readonly design: ListedDesign;
  /** Who drew it last. */
  readonly drawers: ReactNode;
  readonly picture: ReactNode;
  readonly now: number;
  readonly onOpen: () => void;
}) {
  const { design } = props;
  return (
    <Card className="overflow-hidden" onClick={props.onOpen} pressable>
      <span className="block aspect-[16/10] border-b bg-foreground/4">{props.picture}</span>
      <Row
        lead={props.drawers}
        line={countWords(design.screens, "screen")}
        meta={agoWords(design.changedAt, props.now, { style: "compact" })}
        title={design.name}
      />
    </Card>
  );
}

function OpenDesign(props: DesignPanelViewProps & { readonly source: DesignSource }) {
  const { source } = props;
  const body =
    source.state === "reading" ? (
      <Loading label="The design" shape="room" />
    ) : source.state === "gone" || source.state === "refused" ? (
      <div className="flex flex-1 p-4">
        <Card className="flex-1" size="md" variant="well">
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <Text render={<h2 />} variant="headline">
              {source.state === "gone" ? "This design is gone" : "You can't open this design"}
            </Text>
            <Text render={<p />} variant="description">
              {source.state === "gone"
                ? "Somebody deleted or moved it."
                : `Working with ${props.mate} opens it.`}
            </Text>
            <Button onClick={() => props.onWayIn("list")} size="sm" variant="secondary">
              All designs
            </Button>
          </div>
        </Card>
      </div>
    ) : (
      props.canvas
    );
  return <div className="relative flex min-h-0 flex-1 flex-col">{body}</div>;
}
