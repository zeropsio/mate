/**
 * The request id of a person's press on one subject (a project's start, a Mate's face). HQ answers
 * a repeated id with the operation it already holds, whatever that press's body was, so a subject
 * keeps one attempt: the same body while its outcome is open goes under its id again, and any other
 * body is a new press that replaces it.
 */
export interface PressAttempt {
  readonly body: string;
  readonly id: string;
}

export function pressAttemptFor(
  held: PressAttempt | null | undefined,
  body: string,
  newId: () => string,
  open: (id: string) => boolean = () => true,
): PressAttempt {
  return held?.body === body && open(held.id) ? held : { body, id: newId() };
}
