/**
 * A change's one face in its conversation (`changeTokenFace`): the glyph of its stop, `#N` in that
 * stop's ink, and where it is no reply's word its title. A reply's `#N` and a link to its Draft's address, its card's head and the
 * side panel's tab and header all draw it from the one read of HQ's Work (`useChangeTokenFace`), so
 * they recolour together as the work moves. The Draft's host never names it: the card carries that.
 */
import type { ChangeTokenFace } from "@t3tools/client-runtime/zerops/work/changeToken";
import type { ComponentProps } from "react";

import { useChangeTokenFace } from "~/zerops/useChangeTokenFace";
import { useOpenReview } from "~/zerops/review";
import { cn } from "~/lib/utils";
import { pressDraft } from "../chat/pressDraft";
import { InlineButton } from "../ui/button";
import { numberInk, StopGlyph, type StopGlyphTone } from "../ui/stops";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const INK: Record<ChangeTokenFace["state"], StopGlyphTone> = {
  reading: "muted",
  phase: "own",
  failed: "failed",
  ended: "muted",
  folded: "own",
};

/** The words a tab or a reader says for it: `#N` and its title. */
export function changeTokenWords(face: ChangeTokenFace): string {
  const number = `#${String(face.number)}`;
  return face.title === undefined ? number : `${number} ${face.title}`;
}

/** Its stop's glyph in that stop's ink, where a slot of its own holds it (a tab's icon). */
export function ChangeStopGlyph({
  face,
  waits = false,
}: {
  readonly face: ChangeTokenFace;
  /** HQ asks the reader for its next step: the glyph wears their mark. */
  readonly waits?: boolean;
}) {
  return (
    <StopGlyph
      ended={face.state === "ended"}
      label={face.said}
      stop={face.stop}
      tone={INK[face.state]}
      waits={waits}
    />
  );
}

/** `#N` in the secondary ink, red once failed. */
export function ChangeNumberInk({ face }: { readonly face: ChangeTokenFace }) {
  return (
    <span
      className={cn("shrink-0 font-medium tabular-nums", numberInk(INK[face.state]))}
      data-change-number={face.state}
      data-stop={face.stop}
    >
      {`#${String(face.number)}`}
    </span>
  );
}

/** Its glyph, `#N` and title on one line that cuts its title: a panel's header names its work so. */
export function ChangeName({ face }: { readonly face: ChangeTokenFace }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="inline-flex shrink-0 items-center gap-1">
        <ChangeStopGlyph face={face} />
        <ChangeNumberInk face={face} />
      </span>
      {face.title === undefined ? null : (
        <span className="truncate font-medium text-foreground">{face.title}</span>
      )}
    </span>
  );
}

/**
 * The whole token in a line of text: a press that opens what it names. `titled` adds its title in
 * the text's ink; untitled, the title is the press's tooltip and what a reader hears.
 */
export function ChangeTokenView({
  face,
  className,
  titled = true,
  ...props
}: {
  readonly face: ChangeTokenFace;
  readonly titled?: boolean;
} & Omit<ComponentProps<typeof InlineButton>, "children">) {
  const press = (
    <InlineButton
      {...props}
      aria-label={`${changeTokenWords(face)}, ${face.said}`}
      className={className}
      data-change-token={face.state}
      tone="token"
    >
      {/* Its glyph and number never part; the title wraps like the sentence around it. A line
          may break before a picture, so a word joiner keeps the glyph with an opening "(". */}
      <span className="whitespace-nowrap">
        {"\u2060"}
        <ChangeStopGlyph face={face} /> <ChangeNumberInk face={face} />
      </span>
      {!titled || face.title === undefined ? null : <> {face.title}</>}
    </InlineButton>
  );
  // Folded, the tooltip says where its work goes on beside its title.
  const tip =
    face.state === "folded"
      ? [titled ? undefined : face.title, face.said].filter(Boolean).join(" · ")
      : titled
        ? undefined
        : face.title;
  if (tip === undefined) return press;
  return (
    <Tooltip>
      <TooltipTrigger render={press} />
      <TooltipPopup>{tip}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * A change of the conversation's application, named in the Mate's words by its number alone: its
 * card carries its title, so a reply names it once (the audit: a Draft's full title stood in one
 * answer four times, and again on its card). Pressed in its Mate's answer, it goes where every
 * press on a Draft goes (`pressDraft`): its card where it draws one, else its sheet; carried by
 * another's landing, to that change. Anywhere else (a sheet's description, a task's brief) it opens
 * the sheet.
 */
export function ChangeToken({
  appId,
  number,
  inAnswer,
  ...props
}: {
  readonly appId: string;
  readonly number: number;
  /** Named in its Mate's answer in the conversation (`ChatMarkdown`'s `answer`). */
  readonly inAnswer: boolean;
} & Omit<ComponentProps<typeof InlineButton>, "children" | "onClick">) {
  const face = useChangeTokenFace(appId, { number });
  const openReview = useOpenReview();
  const leads = face.into ?? number;
  return (
    <ChangeTokenView
      {...props}
      face={face}
      onClick={(press) => {
        const from = press.currentTarget;
        if (inAnswer) pressDraft({ appId, number: leads, openReview, from });
        else openReview({ kind: "change", groupId: appId, number: leads }, { from });
      }}
      titled={false}
    />
  );
}
