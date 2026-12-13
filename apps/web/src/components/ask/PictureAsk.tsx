/**
 * A Mate's picture ask (`picture-ask` fence) as its card: what the Mate set up, and its one press.
 * With Adobe Express on, the press opens the Express tab on it already set up, and the save goes
 * straight back to the Mate; anyone can answer with their own picture instead. Its progress is read
 * from the conversation, so a reload shows the same: answered, or passed once the person wrote
 * about something else, it shrinks to its title and one line, with nothing left to press.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import type { EnvironmentId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { createContext, type ReactNode, use, useMemo, useRef, useState } from "react";

import { AssetImage } from "~/assets/AssetImage";
import { useMateImage } from "~/assets/MateImages";
import type { ChatMessage } from "~/types";
import { useRightPanelStore } from "../../rightPanelStore";
import { ExpressMark } from "../express/ExpressMark";
import { useExpressOpen } from "../express/expressOpen";
import { expressAvailable } from "../express/expressSdk";
import { Button } from "../ui/button";
import { AskCard, AskFooter, type AskStep, AskSteps } from "./AskCard";
import type { AskState } from "./ask.logic";
import {
  PICTURE_CANVAS_RATIOS,
  PICTURE_CANVASES,
  PICTURE_SHAPES,
  PICTURE_TOOLS,
  type PictureAnswer,
  type PictureAsk,
  fileNameOf,
  parsePictureAsk,
  pictureAnswerName,
  pictureAnswersOf,
  pictureAnswerWords,
  pictureAskSteps,
  pictureAsksPassed,
} from "./pictureAsk.logic";
import { Text } from "~/components/ui/text";
import { PictureFrame } from "~/components/ui/picture-frame";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { Fact, Facts } from "~/components/ui/facts";

interface PictureAskScope {
  /** What each ask has had answered, step by step (`pictureAnswersOf`). */
  readonly answers: ReadonlyMap<string, ReadonlyMap<number, PictureAnswer>>;
  /** The asks the person moved past (`pictureAsksPassed`). */
  readonly passed: ReadonlySet<string>;
  /** Sends an answer's pictures with its words; `null` where the conversation takes none. */
  readonly answer: ((files: File[], words: string) => void) | null;
  readonly mate: string | undefined;
}

export const PictureAskContext = createContext<PictureAskScope>({
  answers: new Map(),
  passed: new Set(),
  answer: null,
  mate: undefined,
});

const NO_STEPS: ReadonlyMap<number, PictureAnswer> = new Map();
const NO_ANSWERS: ReadonlyMap<string, ReadonlyMap<number, PictureAnswer>> = new Map();
const NO_KEYS: ReadonlySet<string> = new Set();

/**
 * The conversation's picture asks as their cards read them: the steps answered and the asks
 * passed. The values change when one of those does, never on each word a Mate writes, so the
 * cards draw only then.
 */
export function usePictureAsks(messages: ReadonlyArray<ChatMessage> | undefined): {
  readonly answers: ReadonlyMap<string, ReadonlyMap<number, PictureAnswer>>;
  readonly passed: ReadonlySet<string>;
} {
  const answers = useMemo(() => pictureAnswersOf(messages ?? []), [messages]);
  const passed = useMemo(() => pictureAsksPassed(messages ?? []), [messages]);
  // A step's picture counts once its address is known: the card shows it then.
  const identity = [
    [...answers].map(
      ([key, steps]) =>
        `${key}:${[...steps]
          .toSorted(([a], [b]) => a - b)
          .map(([step, answer]) => `${step}${answer.url === undefined ? "" : "+"}`)
          .join(",")}`,
    ),
    [...passed].toSorted(),
  ].join("|");
  const [held, hold] = useState({ identity: "", answers: NO_ANSWERS, passed: NO_KEYS });
  if (identity !== held.identity) hold({ identity, answers, passed });
  return identity === held.identity ? held : { answers, passed };
}

/** A fence's card once its words are whole; words that set up no ask stay the code they are. */
export function PictureAskFence({
  code,
  isStreaming,
  threadRef,
  children,
}: {
  readonly code: string;
  readonly isStreaming: boolean;
  readonly threadRef: ScopedThreadRef | undefined;
  readonly children: ReactNode;
}) {
  const ask = useMemo(() => (isStreaming ? null : parsePictureAsk(code)), [code, isStreaming]);
  // Half-written JSON is nothing to read: the card appears once the Mate finished it.
  if (isStreaming) return null;
  if (ask === null || threadRef === undefined) return children;
  return (
    // The card sits in an answer's words; it keeps its own rhythm, not the answer's paragraphs.
    <div className="chat-markdown-island my-4 max-w-[34rem]">
      <PictureAskCard ask={ask} threadRef={threadRef} />
    </div>
  );
}

function PictureAskCard({
  ask,
  threadRef,
}: {
  readonly ask: PictureAsk;
  readonly threadRef: ScopedThreadRef;
}) {
  const { answers, passed, answer, mate } = use(PictureAskContext);
  const express = expressAvailable;
  const working = useExpressOpen((state) => state.working);
  const upload = useRef<HTMLInputElement>(null);
  const answered = answers.get(ask.key) ?? NO_STEPS;
  const steps = pictureAskSteps(ask);
  const next = Array.from({ length: steps }, (_, step) => step).find((step) => !answered.has(step));
  const name = mate ?? MATE_WORD;

  const open = (step: number) => {
    useRightPanelStore.getState().open(threadRef, "express");
    useExpressOpen.getState().request({ kind: "ask", ask, step });
  };
  const state: AskState =
    next === undefined
      ? {
          kind: "done",
          words: oneOrMany(steps, `Sent to ${name}`, `${steps} pictures sent to ${name}`),
          told: null,
        }
      : passed.has(ask.key)
        ? { kind: "replaced", words: "Not answered" }
        : working?.key === ask.key
          ? {
              kind: "working",
              words: `Finish in Adobe Express, then press Use for ${name}.`,
              pressed: null,
            }
          : { kind: "waiting" };
  const live = state.kind === "waiting" || state.kind === "working";
  const ownPicture = live && answer !== null && next !== undefined ? next : null;
  const main = !live
    ? null
    : express
      ? {
          label: expressPress(ask),
          onPress: () => open(next!),
          brand: {
            look: "adobe-express" as const,
            mark: <ExpressMark className="size-5 rounded-mark" />,
          },
        }
      : ownPicture === null
        ? null
        : { label: "Upload a picture", onPress: () => upload.current?.click() };

  return (
    <AskCard
      askId={`picture:${ask.key}`}
      footer={
        <>
          <AskFooter
            also={
              express && ownPicture !== null ? (
                <Button
                  className="@max-md:flex-1"
                  onClick={() => upload.current?.click()}
                  size="md"
                  variant="secondary"
                >
                  Use my own picture
                </Button>
              ) : undefined
            }
            main={main}
            state={state}
          />
          <input
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file === undefined || ownPicture === null || answer === null) return;
              const renamed = new File([file], pictureAnswerName(ask.key, ownPicture, file.name), {
                type: file.type,
              });
              answer([renamed], pictureAnswerWords(ask, ownPicture, { kind: "upload" }));
            }}
            ref={upload}
            type="file"
          />
        </>
      }
      kind="picture"
      state={state.kind}
      title={ask.title}
      where={null}
      why={live && ask.why !== undefined ? { who: name, words: ask.why } : null}
    >
      {live ? (
        <PictureAskBody
          answered={answered}
          ask={ask}
          next={next}
          onOpen={express && next !== undefined ? () => open(next) : undefined}
          threadRef={threadRef}
        />
      ) : state.kind === "done" ? (
        <SentPictures answered={answered} />
      ) : null}
    </AskCard>
  );
}

/**
 * The main press while Adobe Express is on, in Adobe's words for a way into it: the action, then
 * "with Adobe Express" (its partner brand guide). An edit's press names its tool; its steps say
 * which picture is next.
 */
function expressPress(ask: PictureAsk): string {
  switch (ask.kind) {
    case "generate":
      return "Generate image with Adobe Express";
    case "design":
      return "Design with Adobe Express";
    case "edit":
      return `${PICTURE_TOOLS[ask.tool]} with Adobe Express`;
  }
}

function PictureAskBody({
  ask,
  answered,
  next,
  onOpen,
  threadRef,
}: {
  readonly ask: PictureAsk;
  readonly answered: ReadonlyMap<number, PictureAnswer>;
  readonly next: number | undefined;
  /** Opens Adobe Express on the ask, as its main press does; none without Adobe Express. */
  readonly onOpen: (() => void) | undefined;
  readonly threadRef: ScopedThreadRef;
}) {
  const picture = (path: string, size: "sm" | "lg" | "canvas") => (
    <AskPicture
      environmentId={threadRef.environmentId}
      path={path}
      size={size}
      threadId={threadRef.threadId}
    />
  );
  switch (ask.kind) {
    case "generate":
      return (
        <>
          <PictureWords label="Picture of" words={ask.prompt} />
          <PictureFacts
            picture={ask.styleLike === undefined ? null : picture(ask.styleLike, "lg")}
            rows={[
              { label: "Shape", value: PICTURE_SHAPES[ask.shape] },
              ...(ask.styleLike === undefined
                ? []
                : [{ label: "Looks like", value: fileNameOf(ask.styleLike) }]),
            ]}
          />
        </>
      );
    case "edit": {
      const steps: AskStep[] = ask.pictures.map((path, step) => ({
        id: `${step}`,
        label: (
          // A flex box, held to the step's width: inline, it ran as wide as its file's name
          // and the name was cut by the card with no ellipsis.
          <span className="flex min-w-0 items-center gap-2">
            {picture(path, "sm")}
            <span className="truncate">{fileNameOf(path)}</span>
          </span>
        ),
        state: answered.has(step) ? "done" : step === next ? "now" : "next",
        end: answered.has(step) ? "Sent" : undefined,
      }));
      return (
        <>
          <PictureFacts picture={null} rows={[{ label: "Edit", value: PICTURE_TOOLS[ask.tool] }]} />
          <AskSteps steps={steps} />
        </>
      );
    }
    case "design":
      // The design as Adobe Express opens it, in pictures: its canvas, the picture placed on it.
      return (
        <>
          {ask.canvas === undefined && ask.startWith === undefined ? null : (
            <DesignCanvas canvas={ask.canvas} onOpen={onOpen} title={ask.title}>
              {ask.startWith === undefined ? null : picture(ask.startWith, "canvas")}
            </DesignCanvas>
          )}
          {ask.words === undefined ? null : (
            <PictureWords copy label="Words for the design" words={ask.words} />
          )}
        </>
      );
  }
}

/** What the ask is set up with, beside the picture it starts from. */
function PictureFacts({
  picture,
  rows,
}: {
  readonly picture: ReactNode;
  readonly rows: ReadonlyArray<{ readonly label: string; readonly value: string }>;
}) {
  if (rows.length === 0 && picture === null) return null;
  return (
    <div className="flex min-w-0 items-start gap-3">
      {picture}
      <Facts className="flex-1">
        {rows.map((row) => (
          <Fact key={row.label} label={row.label}>
            {row.value}
          </Fact>
        ))}
      </Facts>
    </div>
  );
}

/** Words the ask carries, under their name: the picture's description, or text to paste. */
function PictureWords({
  label,
  words,
  copy = false,
}: {
  readonly label: string;
  readonly words: string;
  readonly copy?: boolean;
}) {
  const { copyToClipboard, isCopied: copied } = useCopyToClipboard({
    timeout: 1500,
    target: label,
  });
  return (
    <figure className="grid min-w-0 gap-1">
      <Text
        className="flex min-h-7 items-center justify-between gap-3"
        render={<figcaption />}
        variant="note"
      >
        {label}
        {copy ? (
          <Button onClick={() => copyToClipboard(words)} size="sm" variant="ghost">
            {copied ? "Copied" : "Copy"}
          </Button>
        ) : null}
      </Text>
      <div className="whitespace-pre-line border-foreground/15 border-s-2 ps-3 text-body text-foreground">
        {words}
      </div>
    </figure>
  );
}

/** A picture the ask names, small: what the Mate means at a glance. */
function AskPicture({
  environmentId,
  threadId,
  path,
  size,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly path: string;
  /** A 32 or 72 px square, or the whole picture filling a design's canvas (`DesignCanvas`). */
  readonly size: "sm" | "lg" | "canvas";
}) {
  const { url } = useMateImage({
    environmentId,
    resource: { _tag: "media-file", threadId, path },
    // Twice the pixels it is drawn at: 32 or 72 px, or a canvas up to 512 px wide.
    rendition:
      size === "sm"
        ? { width: 64, height: 64 }
        : size === "lg"
          ? { width: 144, height: 144 }
          : { width: 1024, height: 1024 },
  });
  if (size === "canvas")
    return url === undefined ? null : (
      <img
        alt={fileNameOf(path)}
        className="size-full rounded-mark object-contain drop-shadow-sm"
        src={url}
      />
    );
  return (
    <PictureFrame
      className={size === "sm" ? "inline-block size-8 shrink-0" : "inline-block size-18 shrink-0"}
      size="control"
    >
      {url === undefined ? null : (
        <img alt={fileNameOf(path)} className="size-full object-cover" src={url} />
      )}
    </PictureFrame>
  );
}

/**
 * The design's canvas across the card, in its own shape, the picture it starts with placed on it:
 * what Adobe Express opens. A press on it opens Adobe Express, as the card's main press does; its
 * size is its caption.
 */
function DesignCanvas({
  canvas,
  onOpen,
  title,
  children,
}: {
  readonly canvas: keyof typeof PICTURE_CANVASES | undefined;
  readonly onOpen: (() => void) | undefined;
  readonly title: string;
  readonly children: ReactNode;
}) {
  const ratio = canvas === undefined ? 1 : PICTURE_CANVAS_RATIOS[canvas];
  const frame = (
    <PictureFrame
      className="block"
      size="control"
      style={{ width: `min(100%, ${Math.round(CANVAS_HEIGHT * ratio)}px)`, aspectRatio: ratio }}
    >
      <span className="flex size-full p-3">{children}</span>
    </PictureFrame>
  );
  return (
    <figure className="m-0 grid min-w-0 gap-1.5">
      {onOpen === undefined ? (
        frame
      ) : (
        <Button aria-label={`${title} in Adobe Express`} onClick={onOpen} variant="bare">
          {frame}
        </Button>
      )}
      {canvas === undefined ? null : (
        <Text render={<figcaption />} variant="note">
          {PICTURE_CANVASES[canvas]}
        </Text>
      )}
    </figure>
  );
}

/** The tallest a design's canvas stands on its card. */
const CANVAS_HEIGHT = 240;

/** What the person sent, step by step: the card keeps its pictures once its presses are gone. */
function SentPictures({ answered }: { readonly answered: ReadonlyMap<number, PictureAnswer> }) {
  const sent = [...answered].toSorted(([a], [b]) => a - b);
  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      {sent.map(([step, answer]) => (
        <SentPicture answer={answer} key={step} />
      ))}
    </div>
  );
}

/** A sent picture 56 px tall in its own shape, a square while its shape is unknown. */
function SentPicture({ answer }: { readonly answer: PictureAnswer }) {
  const ratio =
    answer.width === undefined || answer.height === undefined ? 1 : answer.width / answer.height;
  return (
    <PictureFrame
      className="h-14 shrink-0"
      size="control"
      style={{ width: Math.round(Math.min(SENT_HEIGHT * 3, SENT_HEIGHT * ratio)) }}
    >
      {answer.url === undefined ? null : (
        <AssetImage
          alt=""
          className="size-full object-cover"
          src={answer.url}
          underlay={answer.underlay}
        />
      )}
    </PictureFrame>
  );
}

const SENT_HEIGHT = 56;
