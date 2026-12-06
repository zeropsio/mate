/**
 * A piece of work's process block, drawn from `processSteps`: the one way a work's card, its
 * sheet's Now, the release sheet and a crew's set-up show the steps of the stop it stands at.
 * It turns the derivation's actors into faces and its presses into the kit's buttons, each with
 * its sentence; what a press does is the caller's (`onPress`, by its act and target).
 */
import {
  processSteps,
  type ProcessActor,
  type ProcessBodyLine,
  type ProcessInput,
  type ProcessPerson,
  type ProcessPress,
  type ProcessReader,
  type ProcessRow,
  type ProcessSaid,
  type ProcessStepView,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { CREW_PROCESS_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import { ChevronDownIcon, ChevronRightIcon, GlobeIcon } from "lucide-react";
import { createContext, use, useId, useMemo, useState, type ReactNode } from "react";

import { GitHubIcon } from "~/components/Icons";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import {
  MateFace,
  PersonAvatar,
  ProcessSteps,
  type ProcessBlockItem,
  type ProcessBodyItem,
  type ProcessSubRow,
} from "../primitives";

export interface ProcessBlockProps {
  readonly process: ProcessInput;
  readonly reader: ProcessReader;
  /** Who the surface's head already names: their steps drop their actor line. */
  readonly said?: ProcessSaid | undefined;
  /** The current step alone, as a folded card shows it. */
  readonly folded?: boolean | undefined;
  /** Runs a press; `press.target` names the row it acts on, `press.choice` an answer. */
  readonly onPress?: ((press: ProcessPress) => void) | undefined;
  /** The indicator above the composer counts this work: what waits is drawn named. */
  readonly named?: boolean | undefined;
  /** A write of the surface's is on its way: its acts wait, drawn disabled; a site still opens. */
  readonly writing?: boolean | undefined;
}

/** What a press's look says it does: the work's own acts are the filled and outlined ones. */
const ACTS: ReadonlySet<ProcessPress["look"]> = new Set(["primary", "secondary", "menu"]);
/** The block's `writing`, read by each press however deep the step that holds it. */
const Writing = createContext(false);

function Avatar({ person, size }: { readonly person: ProcessPerson; readonly size: 16 | 24 }) {
  return <PersonAvatar name={person.name} picture={person.picture} size={size} />;
}

function ActorFace({ actor }: { readonly actor: ProcessActor }) {
  switch (actor.kind) {
    case "person":
      return <Avatar person={actor.person} size={16} />;
    case "mate":
      return (
        <MateFace shape={actor.mate.shape} size={16} state={actor.state} tint={actor.mate.tint} />
      );
    case "crew": {
      const faces = [
        ...(actor.crew.lead === undefined ? [] : [actor.crew.lead]),
        ...actor.crew.builders,
      ];
      return (
        <span className="flex items-center -space-x-0.75">
          {faces.map((mate) => (
            <MateFace key={mate.id} shape={mate.shape} size={16} state="idle" tint={mate.tint} />
          ))}
        </span>
      );
    }
    case "place":
      return <GlobeIcon className="size-3.5 text-muted-foreground" />;
    case "github":
      return <GitHubIcon className="size-3.5 text-muted-foreground" />;
    // A role is nobody's face: the empty seat the Board's role seats wear.
    case "role":
      return <PersonAvatar nobody size={16} />;
  }
}

const PRESS_LOOK = {
  primary: { variant: "primary", size: "sm" },
  secondary: { variant: "secondary", size: "sm" },
  site: { variant: "secondary", size: "sm" },
  quiet: { variant: "ghost", size: "md" },
  more: { variant: "ghost-aside", size: "xs" },
  menu: { variant: "primary", size: "lg" },
} as const;

function Press({
  press,
  onPress,
  quiet = false,
}: {
  readonly press: ProcessPress;
  readonly onPress: ProcessBlockProps["onPress"];
  /** Drawn quiet whatever its look: a folded block's one press. */
  readonly quiet?: boolean;
}) {
  const look = PRESS_LOOK[quiet ? "quiet" : press.look];
  const writing = use(Writing);
  const tipId = useId();
  const button = (
    <Button
      aria-describedby={press.tip === undefined ? undefined : tipId}
      aria-haspopup={press.look === "menu" ? "menu" : undefined}
      disabled={writing && ACTS.has(press.look)}
      onClick={() => onPress?.(press)}
      size={look.size}
      variant={look.variant}
    >
      {press.look === "site" && !quiet ? <GlobeIcon /> : null}
      {press.label}
      {press.look === "more" ? <ChevronRightIcon className="size-3.5" /> : null}
      {press.look === "menu" && !quiet ? <ChevronDownIcon aria-hidden="true" /> : null}
    </Button>
  );
  if (press.tip === undefined) return button;
  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <span hidden id={tipId}>
        {press.tip}
      </span>
      <TooltipPopup>{press.tip}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * A question answered in the person's own words: the field and its press, which sends what was
 * written as the press's `choice`. Enter sends too; an empty answer sends nothing.
 */
function Reply({
  press,
  onPress,
}: {
  readonly press: ProcessPress;
  readonly onPress: ProcessBlockProps["onPress"];
}) {
  const [text, setText] = useState("");
  const send = () => {
    const answer = text.trim();
    if (answer.length === 0) return;
    onPress?.({ ...press, choice: answer });
    setText("");
  };
  return (
    <form
      className="flex min-w-0 flex-1 items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <span className="flex min-w-0 flex-1">
        <Input
          aria-label={CREW_PROCESS_WORDS.answerField}
          onChange={(event) => setText(event.target.value)}
          placeholder={CREW_PROCESS_WORDS.answerField}
          size="sm"
          value={text}
        />
      </span>
      <Button disabled={text.trim().length === 0} size="sm" type="submit" variant="primary">
        {press.label}
      </Button>
    </form>
  );
}

function presses(
  list: ReadonlyArray<ProcessPress>,
  onPress: ProcessBlockProps["onPress"],
): ReactNode {
  return list.length === 0 ? undefined : (
    <>
      {list.map((press) => (
        <Press
          key={`${press.act}:${press.target ?? ""}:${press.choice ?? ""}`}
          onPress={onPress}
          press={press}
        />
      ))}
    </>
  );
}

function bodyItem(line: ProcessBodyLine, onPress: ProcessBlockProps["onPress"]): ProcessBodyItem {
  switch (line.kind) {
    case "answered":
      return {
        kind: "answered",
        key: line.key,
        text: line.question,
        answer: (
          <>
            <span className="text-foreground">{line.choice}</span>
            <Avatar person={line.by} size={16} />
          </>
        ),
        time: line.at,
      };
    case "said":
      return { kind: "said", key: line.key, text: line.text, muted: line.muted };
    case "reply":
      return {
        kind: "presses",
        key: line.key,
        presses: <Reply onPress={onPress} press={line.press} />,
      };
    case "presses":
      return {
        kind: "presses",
        key: line.key,
        presses: presses(line.presses, onPress),
        quiet:
          line.quiet === undefined ? undefined : <Press onPress={onPress} press={line.quiet} />,
      };
  }
}

/** A row's face, a press where it opens its crewmate's own conversation. */
function RowFace({
  actor,
  press,
  onPress,
}: {
  readonly actor: ProcessActor;
  readonly press: ProcessPress | undefined;
  readonly onPress: ProcessBlockProps["onPress"];
}) {
  if (press === undefined || onPress === undefined) return <ActorFace actor={actor} />;
  return (
    <Button
      aria-label={press.label}
      onClick={(event) => {
        // The row opens and closes on a click; its face goes elsewhere.
        event.stopPropagation();
        onPress(press);
      }}
      variant="bare"
    >
      <ActorFace actor={actor} />
    </Button>
  );
}

function subRow(row: ProcessRow, onPress: ProcessBlockProps["onPress"]): ProcessSubRow {
  const { titlePress } = row;
  return {
    id: row.key,
    glyph: row.glyph,
    face:
      row.actor === undefined ? undefined : (
        <RowFace actor={row.actor} onPress={onPress} press={row.facePress} />
      ),
    title: row.title,
    onTitle: titlePress === undefined ? undefined : () => onPress?.(titlePress),
    record:
      row.record === undefined ? undefined : (
        <>
          <span>{row.record.choice}</span>
          <Avatar person={row.record.by} size={16} />
        </>
      ),
    need: row.need,
    time: row.time,
    body:
      row.body === undefined
        ? undefined
        : { tone: row.body.tone, items: row.body.lines.map((line) => bodyItem(line, onPress)) },
    open: row.open,
  };
}

function blockItem(item: ProcessStepView, onPress: ProcessBlockProps["onPress"]): ProcessBlockItem {
  switch (item.kind) {
    case "step":
      return {
        kind: "step",
        id: item.key,
        mark: item.mark,
        title: item.act,
        actor:
          item.actor === undefined
            ? undefined
            : { face: <ActorFace actor={item.actor} />, name: item.actor.name },
        meter: item.meter,
        tag: item.tag,
        figure: item.figure,
        // A step's own presses: What changed › and Stop before its time, a site after it.
        trailing: presses(
          item.presses.filter(({ look }) => look === "more" || look === "quiet"),
          onPress,
        ),
        time: item.time,
        end: presses(
          item.presses.filter(({ look }) => look !== "more" && look !== "quiet"),
          onPress,
        ),
        word: item.word,
        rows: item.rows?.map((row) => subRow(row, onPress)),
      };
    case "person": {
      const { opens } = item;
      const first = item.presses[0];
      return {
        kind: "person",
        id: item.key,
        title: item.title,
        avatar: <Avatar person={item.person} size={24} />,
        tone: item.tone,
        cause: item.cause,
        rows: item.rows?.map((row) => subRow(row, onPress)),
        presses: presses(item.presses, onPress),
        quiet:
          item.quiet === undefined ? undefined : <Press onPress={onPress} press={item.quiet} />,
        onOpen: opens === undefined ? undefined : () => onPress?.(opens),
        foldedPress:
          first === undefined ? undefined : <Press onPress={onPress} press={first} quiet />,
      };
    }
    case "link": {
      const { press } = item;
      return {
        kind: "link",
        id: item.key,
        title: item.title,
        meter: item.meter,
        word: item.word,
        onPress: () => onPress?.(press),
      };
    }
  }
}

export function ProcessBlock({
  process,
  reader,
  said,
  folded = false,
  onPress,
  named = false,
  writing = false,
}: ProcessBlockProps) {
  const view = useMemo(() => processSteps(process, reader, { said }), [process, reader, said]);
  return (
    <Writing value={writing}>
      <ProcessSteps
        current={view.current}
        density="block"
        folded={folded}
        named={named}
        steps={view.steps.map((item) => blockItem(item, onPress))}
      />
    </Writing>
  );
}
