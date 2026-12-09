/**
 * A change's one face in its conversation (`changeTokenFace`): the glyph of its stop, `#N` in that
 * stop's ink, its title. A reply's `#N` and a link to its Draft's address, its card's head and the
 * side panel's tab and header all draw it from the one read of HQ's Work (`useChangeTokenFace`), so
 * they recolour together as the work moves. The Draft's host never names it: the card carries that.
 */
import {
  changeTokenFace,
  type ChangeTokenFace,
} from "@t3tools/client-runtime/zerops/work/changeToken";
import { useMemo, type ComponentProps } from "react";

import { useWorkChange } from "~/zerops/useAppWork";
import { cn } from "~/lib/utils";
import { InlineButton } from "../ui/button";
import { StopGlyph, stopInk, type StopGlyphTone } from "../ui/stops";

const INK: Record<ChangeTokenFace["state"], StopGlyphTone> = {
  reading: "muted",
  phase: "own",
  failed: "failed",
  ended: "muted",
};

/** A change's face, from HQ's Work verdict on its own record (held while the caller is drawn). */
export function useChangeTokenFace(
  appId: string | null,
  change: { readonly repo: string; readonly number: number },
): ChangeTokenFace {
  const work = useWorkChange(appId, change);
  return useMemo(() => changeTokenFace(change.number, work), [change.number, work]);
}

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
  return <StopGlyph label={face.said} stop={face.stop} tone={INK[face.state]} waits={waits} />;
}

/** `#N` in its stop's ink. */
export function ChangeNumber({ face }: { readonly face: ChangeTokenFace }) {
  return (
    <span
      className={cn("shrink-0 font-medium tabular-nums", stopInk(face.stop, INK[face.state]))}
      data-change-number={face.state}
      data-stop={face.stop}
    >
      {`#${String(face.number)}`}
    </span>
  );
}

/** Its glyph and `#N` in its stop's ink: where its title stands beside it as a heading. */
export function ChangeMark({
  face,
  waits = false,
  className,
}: {
  readonly face: ChangeTokenFace;
  readonly waits?: boolean;
  readonly className?: string | undefined;
}) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1", className)}>
      <ChangeStopGlyph face={face} waits={waits} />
      <ChangeNumber face={face} />
    </span>
  );
}

/** Its mark and title on one line that cuts its title: a panel's header names its work so. */
export function ChangeName({ face }: { readonly face: ChangeTokenFace }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <ChangeMark face={face} />
      {face.title === undefined ? null : (
        <span className="truncate font-medium text-foreground">{face.title}</span>
      )}
    </span>
  );
}

/** The whole token in a line of text: a press that opens what it names, its title in the text's ink. */
export function ChangeTokenView({
  face,
  className,
  ...props
}: { readonly face: ChangeTokenFace } & Omit<ComponentProps<typeof InlineButton>, "children">) {
  return (
    <InlineButton
      {...props}
      aria-label={`${changeTokenWords(face)}, ${face.said}`}
      className={className}
      data-change-token={face.state}
      tone="token"
    >
      <ChangeMark face={face} />
      {face.title === undefined ? null : <span className="font-medium">{face.title}</span>}
    </InlineButton>
  );
}

/** A change of the conversation's application, named by its token. */
export function ChangeToken({
  appId,
  repo,
  number,
  ...props
}: {
  readonly appId: string;
  readonly repo: string;
  readonly number: number;
} & Omit<ComponentProps<typeof InlineButton>, "children">) {
  const face = useChangeTokenFace(appId, { repo, number });
  return <ChangeTokenView {...props} face={face} />;
}
