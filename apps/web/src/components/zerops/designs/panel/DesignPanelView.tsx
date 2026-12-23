/**
 * The Design tab as it stands, drawn from its inputs alone: the way in (no design yet, the styles to
 * start from, the Mate's designs) or one design open with its canvas. `DesignPanel` gives it the
 * Mate's data; the kit's flow gives it fixtures.
 */
import type { DesignListView } from "@t3tools/client-runtime/zerops/designList";
import { countWords } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";
import {
  ChevronLeftIcon,
  MessageSquareTextIcon,
  PaletteIcon,
  PenToolIcon,
  SquareDashedIcon,
} from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { Input } from "~/components/ui/input";
import { Kbd } from "~/components/ui/kbd";
import { Loading } from "~/components/ui/loading";
import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Text } from "~/components/ui/text";

import type { DesignSource } from "../source";
import { StylePicker } from "./StylePicker";

export type { DesignListView };

/** How a new design starts: a style's theme and sample, words for the Mate, or a blank screen. */
export type DesignStart = {
  readonly name: string;
  /** The working copy it goes in (`DesignListView`'s `copies`). */
  readonly copy: string;
} & (
  | { readonly kind: "style"; readonly style: string }
  | { readonly kind: "words" }
  | { readonly kind: "empty" }
);

/** The way in's own pages: where to start, and the styles. */
export type DesignWayIn = "list" | "start" | "styles";

export interface DesignPanelViewProps {
  readonly mate: string;
  readonly list: DesignListView;
  /** The design this tab holds; null: the way in. */
  readonly open: DesignSource | null;
  readonly wayIn: DesignWayIn;
  /** The working copy this conversation works in, where a new design starts; null: the first. */
  readonly homeCopy: string | null;
  readonly onWayIn: (page: DesignWayIn) => void;
  readonly onOpen: (path: string) => void;
  /** Answers why it could not, or null once the design stands. */
  readonly onStart: (start: DesignStart) => Promise<string | null>;
  /** The open design's canvas. */
  readonly canvas: ReactNode;
  /** A design's first screens, small, for its card in the list. */
  readonly picture: (path: string) => ReactNode;
  /** Puts the focus in the composer with what the canvas points at (⌘K). */
  readonly onAsk: () => void;
  /** Ask's keys as this platform says them: ⌘K, Ctrl+K. */
  readonly askKeys: string;
  readonly now: number;
}

export function DesignPanelView(props: DesignPanelViewProps) {
  if (props.open !== null) return <OpenDesign {...props} source={props.open} />;
  return (
    <div className="@container flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-5 pb-4">
      <WayIn {...props} />
    </div>
  );
}

function WayIn(props: DesignPanelViewProps) {
  const { list } = props;
  const [name, setName] = useState("");
  const [chosenCopy, setCopy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  if (list.state === "reading") return <Loading count={2} label="The designs" shape="cards" />;
  if (list.state === "failed") {
    return <Failure cause={`${props.mate}'s designs could not be read.`} details={list.message} />;
  }
  const copy =
    chosenCopy ??
    (props.homeCopy !== null && list.copies.includes(props.homeCopy)
      ? props.homeCopy
      : (list.copies[0] ?? null));
  // Said where it was pressed: a write that could not reach the Mate fails at once.
  const start = (
    begin:
      | { readonly kind: "words" | "empty" }
      | { readonly kind: "style"; readonly style: string },
  ) => {
    if (copy === null) return;
    setStarting(true);
    setFailure(null);
    void props.onStart({ ...begin, name: name.trim(), copy }).then((why) => {
      setStarting(false);
      setFailure(why);
    });
  };
  const said = failure === null ? null : <Failure cause={failure} />;
  const none = list.designs.length === 0;
  const page = none && props.wayIn === "list" ? "start" : props.wayIn;
  const back = none ? undefined : () => props.onWayIn("list");
  if (page === "styles") {
    return (
      <>
        <PageHead back={() => props.onWayIn("start")} backLabel="Start" title="Pick a style" />
        {said}
        <StylePicker
          disabled={starting || copy === null}
          onPick={(style) => start({ kind: "style", style })}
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
          copies={list.copies}
          copy={copy}
          first={none}
          mate={props.mate}
          name={name}
          onCopy={setCopy}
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
          {`${props.mate}'s designs`}
        </Text>
        <Button onClick={() => props.onWayIn("start")} size="sm" variant="secondary">
          <PenToolIcon aria-hidden="true" />
          New design
        </Button>
      </header>
      <div className="grid grid-cols-1 gap-3 @md:grid-cols-2">
        {list.designs.map((design) => (
          <DesignCard
            design={design}
            key={design.path}
            now={props.now}
            onOpen={() => props.onOpen(design.path)}
            picture={props.picture(design.path)}
          />
        ))}
      </div>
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

/** A working copy in words: its folder, or the Mate's own for the server's. */
const copyWords = (copy: string, mate: string): string =>
  copy === "" ? `${mate}'s own folder` : copy;

function StartDesign(props: {
  readonly mate: string;
  readonly first: boolean;
  readonly name: string;
  readonly onName: (name: string) => void;
  readonly copies: ReadonlyArray<string>;
  /** null: the Mate has no working copy a design can go in. */
  readonly copy: string | null;
  readonly onCopy: (copy: string) => void;
  readonly onStart: (begin: { readonly kind: "words" | "empty" }) => void;
  readonly onStyles: () => void;
  readonly starting: boolean;
  readonly said: ReactNode;
}) {
  const nameId = useId();
  const blocked = props.starting || props.copy === null;
  return (
    <Card size="md" variant="well">
      <div className="flex flex-col gap-5 py-1">
        {props.first ? (
          <header className="flex items-center gap-3">
            <LogoTile>
              <PenToolIcon />
            </LogoTile>
            <div className="flex min-w-0 flex-col">
              <Text render={<h2 />} variant="headline">
                {`Draw screens with ${props.mate}`}
              </Text>
              <Text render={<p />} variant="description">
                {props.copy === null
                  ? `${props.mate} has no code yet for a design to go in.`
                  : `Each screen is a file in ${props.mate}'s code.`}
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
          {props.copies.length > 1 && props.copy !== null ? (
            <div className="flex min-w-0 flex-col gap-1.5">
              <Text render={<span />} variant="label">
                Goes in
              </Text>
              <Select
                onValueChange={(value) => {
                  if (typeof value === "string") props.onCopy(value);
                }}
                value={props.copy}
              >
                <SelectTrigger aria-label="Goes in">
                  <SelectValue>{copyWords(props.copy, props.mate)}</SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  {props.copies.map((copy) => (
                    <SelectItem hideIndicator key={copy} value={copy}>
                      {copyWords(copy, props.mate)}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          ) : null}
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

function DesignCard(props: {
  readonly design: Extract<DesignListView, { readonly state: "known" }>["designs"][number];
  readonly picture: ReactNode;
  readonly now: number;
  readonly onOpen: () => void;
}) {
  const { design } = props;
  return (
    <Card className="overflow-hidden" onClick={props.onOpen} pressable>
      <span className="block aspect-[16/10] border-b bg-foreground/4">{props.picture}</span>
      <Row
        line={countWords(design.screens, "screen")}
        meta={agoWords(design.changedAt, props.now, { style: "compact" })}
        title={design.name}
      />
    </Card>
  );
}

const STATE_WORDS: Partial<Record<DesignSource["state"], string>> = {
  away: "Not connected: the files as last read",
};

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
                ? `${source.path} isn't in ${props.mate}'s code any more.`
                : `Its files are ${props.mate}'s to share.`}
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
  const said = STATE_WORDS[source.state];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 px-2">
        <Button onClick={() => props.onWayIn("list")} size="sm" variant="ghost">
          <ChevronLeftIcon aria-hidden="true" />
          Designs
        </Button>
        <Text className="min-w-0 flex-1" truncate variant="meta">
          {said}
        </Text>
        {source.state === "live" || source.state === "away" ? (
          <Button onClick={props.onAsk} size="sm" variant="secondary">
            {`Ask ${props.mate}`}
            <Kbd>{props.askKeys}</Kbd>
          </Button>
        ) : null}
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col">{body}</div>
    </div>
  );
}
