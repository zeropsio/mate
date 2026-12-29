/**
 * Words that did not go to their Mate, said to a person who is no longer in its conversation: their
 * words wait there, and the notice opens it.
 *
 * @module zerops/sendStayed
 */
import { noticeDoor } from "~/lib/notices";

/** What became of a message to `name`: not sent, or, with no answer, not known. */
export const stayedTitle = (name: string, unsure: boolean): string =>
  unsure ? `No answer from ${name}` : `Not sent to ${name}`;

export function tellSendStayed(input: {
  readonly title: string;
  readonly why: string;
  /** Where the words wait. */
  readonly place?: "composer" | "conversation";
  readonly open: () => void;
}): void {
  noticeDoor.add(
    noticeDoor.stacked({
      type: "error",
      title: input.title,
      description: `${input.why} Your words wait in its ${input.place ?? "composer"}.`,
      timeout: 0,
      actionProps: { children: "Open", onClick: input.open },
      data: { hideCopyButton: true },
    }),
  );
}
