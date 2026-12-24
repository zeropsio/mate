/**
 * The canvas's corner while an earlier state of the design is looked at: its own bar, which says
 * so and brings it back. The states themselves are listed by the history's card.
 */
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";
import { ChevronLeftIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { Toolbar } from "~/components/ui/toolbar";

import { Tip } from "../canvas/Tip";

/** When an earlier state was, in a phone's few letters: "5m ago". */
export const pastShortWords = (at: string, now: number): string =>
  agoWords(at, now, { style: "compact" }) ?? "";

/** What the corner says of an earlier state looked at: when it was, or why it is not there yet. */
export function pastWords(input: {
  readonly at: string;
  readonly now: number;
  readonly reading: boolean;
  readonly waitsFor?: string | undefined;
}): string {
  if (input.reading && input.waitsFor !== undefined)
    return `${input.waitsFor}. It opens right after.`;
  const ago = agoWords(input.at, input.now, { style: "sentence" });
  return `${input.reading ? "Reading it as it was" : "As it was"} ${ago}`;
}

/**
 * The canvas's corner while it shows the design as it was: the way back to now, which state this
 * is, and the one act, bringing it back. What that takes along is said at the press, before it.
 */
export function PastLine(props: {
  /** When it was, as the corner says it (`pastWords`). */
  readonly words: string;
  /** When it was, in a phone's few letters ("5m ago"): the bar says it there too. */
  readonly short: string;
  /** Still being read or drawn: what stood before is under the line meanwhile. */
  readonly reading: boolean;
  /** Whose work since then goes with it, as it is brought back. */
  readonly since?: ReadonlyArray<string> | undefined;
  /** How many notes are on pages it did not have yet. */
  readonly notesWithoutPage?: number | undefined;
  /** Back to now was pressed: the design is about to stand in its place. */
  readonly leaving: boolean;
  /** Absent for a person who may only look. */
  readonly onBringBack?: (() => Promise<string | null>) | undefined;
  readonly onNow: () => void;
}) {
  const [going, setGoing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { onBringBack, since = [], notesWithoutPage = 0 } = props;
  const takes = [
    ...(since.length === 0 ? [] : [`Also undoes what ${listWords(since)} did since`]),
    ...(notesWithoutPage === 0
      ? []
      : [
          oneOrMany(
            notesWithoutPage,
            "A note is on a page it didn't have yet, and stays on the canvas without it",
            `${String(notesWithoutPage)} notes are on pages it didn't have yet, and stay on the canvas without them`,
          ),
        ]),
  ].join(". ");
  const bring =
    onBringBack === undefined ? null : (
      <Button
        aria-busy={going}
        disabled={going || props.reading || props.leaving}
        onClick={() => {
          setGoing(true);
          setFailure(null);
          void onBringBack().then((why) => {
            setGoing(false);
            setFailure(why);
          });
        }}
        size="xs"
        variant="ghost"
      >
        {going ? <Spinner size="xs" /> : null}
        Bring it back
      </Button>
    );
  return (
    <div className="flex items-start gap-2" data-canvas-chrome>
      <Toolbar aria-label="The design as it was" className="min-h-9" size="stage">
        <Button
          aria-label="Back to now"
          disabled={props.leaving}
          onClick={props.onNow}
          size="xs"
          variant="ghost"
        >
          {props.leaving ? <Spinner size="xs" /> : <ChevronLeftIcon aria-hidden="true" />}
          <span className="@max-md:hidden">Back to now</span>
        </Button>
        {/* On a phone's width it says when in a few letters: the history's sheet may be closed. */}
        <Separator className="mx-1 h-4" orientation="vertical" />
        <span className="flex items-center gap-1.5 px-2 text-line whitespace-nowrap text-foreground">
          {props.reading ? <Spinner size="xs" /> : null}
          <span className="@max-md:hidden">{props.words}</span>
          <span className="hidden @max-md:inline">{props.short}</span>
        </span>
        {bring === null ? null : (
          <>
            <Separator className="mx-1 h-4" orientation="vertical" />
            {takes === "" ? (
              bring
            ) : (
              <Tip label={takes} side="bottom">
                {bring}
              </Tip>
            )}
          </>
        )}
      </Toolbar>
      {failure === null ? null : <Failure cause={failure} />}
    </div>
  );
}
