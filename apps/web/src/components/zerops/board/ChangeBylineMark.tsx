import type { ChangeByline } from "@t3tools/client-runtime/zerops/work/changeByline";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { Fragment } from "react";

import { cn } from "~/lib/utils";
import { Text } from "../../ui/text";
import { MateFace } from "../primitives";
import { BoardPersonMark } from "./TaskLine";

/**
 * Who a change is by (`changeByline`): its author's avatar and name, or "Built by" and its Mate's
 * face and name where no person asked for it, then each other person who accepted or merged it. A Board row
 * draws who does or did the work (`workByline`), its Mate's face in its mood, after its title, and
 * keeps the faces alone on a phone, the line their accessible name.
 */
export function ChangeBylineMark({
  byline,
  face,
  state = "idle",
  className,
}: {
  readonly byline: ChangeByline;
  /** Its Mate's face, for a change no person asked for. */
  readonly face:
    | { readonly tint?: MateTintId | undefined; readonly shape?: MateShapeId | undefined }
    | undefined;
  /** Its Mate's mood, as the menu draws its face: at work, waiting on someone, at rest. */
  readonly state?: MateMarkState;
  readonly className?: string | undefined;
}) {
  const { by, others } = byline;
  const words = by.kind === "mate" ? `Built by ${byline.words}` : byline.words;
  const hidden = "max-sm:hidden";
  const name = cn("truncate", hidden);
  return (
    <span
      aria-label={words}
      className={cn("flex min-w-0 items-center gap-1.5", className)}
      data-change-byline={words}
      role="img"
    >
      {by.kind === "mate" ? (
        <Text
          aria-hidden="true"
          className={cn("shrink-0", hidden)}
          render={<span />}
          variant="meta"
        >
          Built by
        </Text>
      ) : null}
      {by.kind === "person" ? (
        <BoardPersonMark named={by.name} userId={by.userId} />
      ) : (
        <MateFace shape={face?.shape} size={16} state={state} tint={face?.tint ?? "slate"} />
      )}
      <Text aria-hidden="true" className={name} render={<span />} variant="meta">
        {by.name}
      </Text>
      {others.map((other) => (
        <Fragment key={other.act}>
          <Text
            aria-hidden="true"
            className={cn("shrink-0", hidden)}
            render={<span />}
            variant="meta"
          >
            {`· ${other.act} by`}
          </Text>
          <BoardPersonMark named={other.name} userId={other.userId} />
          <Text aria-hidden="true" className={name} render={<span />} variant="meta">
            {other.name}
          </Text>
        </Fragment>
      ))}
    </span>
  );
}
