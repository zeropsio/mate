import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import type { StartAnswer, StartAskValue } from "@t3tools/contracts";

import { Badge } from "../ui/badge";
import { Card } from "../ui/card";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { AskCard, AskFooter } from "./AskCard";
import { type AskState, NOT_NEEDED } from "./ask.logic";
import { startAskAnswered, type startAskRows } from "./startAsk.logic";

type Choices = ReturnType<typeof startAskRows>;

const REASON_SENTENCE = {
  "same-files": "The new work touches the same files.",
  "nothing-in-common": "The new work has nothing in common with it.",
} as const;
const REASON_WORDS = {
  "same-files": "touches the same files",
  "nothing-in-common": "nothing in common",
} as const;

/**
 * One choice: a tile that is the whole press, the Mate's pick standing out as the one next step,
 * and under its words what choosing it means.
 */
function Choice({
  answer,
  title,
  line,
  suggested,
  sending,
  onAnswer,
  waiting = false,
}: {
  /** None for a place that waits: it reads as a choice and takes no press yet. */
  readonly answer: StartAnswer | undefined;
  readonly title: string;
  readonly line: string | undefined;
  readonly suggested: boolean;
  readonly sending: StartAnswer | undefined;
  readonly onAnswer: ((answer: StartAnswer) => void) | undefined;
  readonly waiting?: boolean;
}) {
  const words = (
    <span className="grid min-w-0 gap-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <Text className="min-w-0 truncate" render={<span />} variant="heading">
          {title}
        </Text>
        {suggested ? <Badge tone="info">Suggested</Badge> : null}
        {waiting ? <Badge>Waits</Badge> : null}
        {sending !== undefined && sending === answer ? (
          <span className="ms-auto flex shrink-0">
            <Spinner size="xs" />
          </span>
        ) : null}
      </span>
      {line === undefined ? null : (
        <Text render={<span />} variant="remark">
          {line}
        </Text>
      )}
    </span>
  );
  const variant = suggested ? "wash" : "well";
  return (
    <li className="grid min-w-0">
      {onAnswer === undefined || answer === undefined ? (
        <Card size="sm" variant={variant}>
          {words}
        </Card>
      ) : (
        <Card
          pressable
          render={
            <button
              disabled={sending !== undefined}
              onClick={() => onAnswer(answer)}
              type="button"
            />
          }
          size="sm"
          variant={variant}
        >
          {words}
        </Card>
      )}
    </li>
  );
}

/** What stands under the title: the accepted work the question is about, or why none is left. */
function situation({ rows, gone }: Choices): string {
  const [only] = rows;
  if (only !== undefined)
    return oneOrMany(
      rows.length,
      `"${only.title}" is accepted but not merged yet.`,
      `${rows.length} changes are accepted but not merged yet.`,
    );
  const [left] = gone;
  if (left === undefined) return "Nothing accepted waits to be merged.";
  if (gone.length > 1)
    return "The accepted changes merged or closed, so only the merged code is left.";
  return left.merged
    ? `"${left.title}" has merged, so the merged code has it.`
    : `"${left.title}" is no longer open, so only the merged code is left.`;
}

type Places = NonNullable<Choices["places"]>;

/** What stands under a placement card's title: why the Mate asks, by the Draft it is about. */
function placeSituation({ rows, gone, why }: Places): string {
  const about = rows.find((row) => row.kind !== "main");
  if (about === undefined) {
    const [left] = gone;
    if (left === undefined) return "Only the merged code is left.";
    return left.merged
      ? `#${left.number} has merged, so the merged code has it.`
      : `#${left.number} is no longer open.`;
  }
  const draft = `#${about.number}`;
  switch (why) {
    case "needs":
      return rows.some((row) => row.kind === "waiting")
        ? `It needs work from ${draft}, which is not accepted yet.`
        : `It needs work from ${draft}.`;
    case "same-files":
      return `It touches the same files as ${listWords([
        ...new Set(rows.flatMap((row) => (row.kind === "main" ? [] : [`#${row.number}`]))),
      ])}.`;
    case "set-to-merge":
      // zcp asks this only of a Draft whose Accept stands; how far it goes is HQ's to say.
      if (about.kind !== "into" || about.accept === undefined) return `${draft} is open.`;
      return {
        unsaid: `${draft} is accepted.`,
        alone: `${draft} is accepted. Its merge waits for a person.`,
        merges: `${draft} is accepted and merges once its build passes.`,
        live: `${draft} is accepted. Once its build passes, it merges and goes live.`,
      }[about.accept];
    default:
      return `${draft} is open.`;
  }
}

/** One place's words: its title and what choosing it means. */
function placeWords(
  row: Places["rows"][number],
  why: Places["why"],
  gone: Places["gone"],
): { readonly title: string; readonly line: string } {
  switch (row.kind) {
    case "into": {
      const accept = row.accept === "unsaid" && why !== "set-to-merge" ? undefined : row.accept;
      return {
        title: `Add to #${row.number}`,
        line:
          accept === undefined
            ? "One Draft · you review and accept them together"
            : accept === "merges" || accept === "live"
              ? "Add to it and accept again · it merges only after your Accept"
              : "Adding ends its Accept · you accept them together",
      };
    }
    case "waiting":
      return {
        title: `Its own Draft on top of #${row.number}`,
        line: `Accept #${row.number} first · it can start once you do`,
      };
    case "on":
      return {
        title: `Its own Draft on top of #${row.number}`,
        line: `Built on #${row.number}'s accepted version · each is accepted on its own`,
      };
    case "main": {
      const left = row.without.filter((number) => !gone.some((draft) => draft.number === number));
      const work = oneOrMany(
        left.length,
        `#${left[0]}'s work`,
        `the work of ${listWords(left.map((number) => `#${number}`))}`,
      );
      return {
        title: why === "set-to-merge" ? "Its own Draft" : "From the merged code",
        line:
          left.length === 0
            ? "A Draft of its own from the merged code"
            : why === "set-to-merge"
              ? `From the merged code · it will not show ${work}`
              : `It will not show ${work}`,
      };
    }
  }
}

/** A Draft a place stood on that left while other places stay: one quiet line under them. */
function placeLeftWords({ rows, gone }: Places): string | undefined {
  if (rows.every((row) => row.kind === "main") || gone.length === 0) return undefined;
  return gone
    .map(({ number, merged }) =>
      merged
        ? `#${number} has merged, so the merged code has it.`
        : `#${number} is no longer open.`,
    )
    .join(" ");
}

/** An offered change that left while other choices stay: one quiet line under them. */
function leftWords({ rows, gone }: Choices): string | undefined {
  if (rows.length === 0 || gone.length === 0) return undefined;
  return gone
    .map(({ title, merged }) =>
      merged
        ? `"${title}" has merged, so the merged code has it.`
        : `"${title}" is no longer open.`,
    )
    .join(" ");
}

export function StartAsk({
  ask,
  askId,
  mateName,
  choices,
  standing,
  author,
  clock,
  sending,
  failure,
  onAnswer,
  notNow,
}: {
  readonly ask: StartAskValue;
  readonly askId: string;
  readonly mateName: string;
  readonly choices: Choices;
  readonly standing:
    | { readonly kind: "open"; readonly unavailable?: string }
    | { readonly kind: "answered"; readonly answer: string }
    | { readonly kind: "notNow" }
    | { readonly kind: "closed" };
  readonly author: (id: string) => string | undefined;
  readonly clock: (iso: string) => string;
  /** The answer on its way to the Mate: its row spins and every row holds. */
  readonly sending?: StartAnswer | undefined;
  readonly failure?: string | undefined;
  readonly onAnswer?: ((answer: StartAnswer) => void) | undefined;
  /**
   * Not needed, under ··· on its head: closes the card unanswered for good, telling the Mate nothing,
   * so it is never called Not now, which promises the Mate may ask again.
   */
  readonly notNow?: { readonly sending: boolean; readonly onPress: () => void } | undefined;
}) {
  const { rows, reason, mainSuggested, work, places } = choices;
  const single = rows.length === 1;
  // Where its choices stand today is said while it asks; a settled card says only its answer.
  const open = standing.kind === "open";
  const answered =
    standing.kind === "answered" ? startAskAnswered(ask, standing.answer) : undefined;
  const state: AskState =
    standing.kind === "answered"
      ? answered === undefined
        ? // An answer that named no choice asked for the choices anew: the next card holds them.
          { kind: "replaced", words: "Asked again below" }
        : {
            kind: "done",
            told: null,
            words:
              answered.kind === "main"
                ? "Start from the merged code"
                : answered.kind === "into"
                  ? `Added to #${answered.number}`
                  : answered.kind === "on"
                    ? `Its own Draft on top of #${answered.number}`
                    : `Build on "${answered.title}"`,
          }
      : standing.kind === "notNow"
        ? { kind: "notNow", words: NOT_NEEDED }
        : standing.kind === "closed"
          ? { kind: "replaced", words: "The question closed without an answer" }
          : notNow?.sending === true
            ? { kind: "working", words: "Closing…", pressed: null }
            : standing.unavailable === undefined
              ? { kind: "waiting" }
              : { kind: "othersToAnswer", words: standing.unavailable };
  const mainLine =
    rows.length === 0
      ? undefined
      : single
        ? `${mainSuggested && reason !== undefined ? `${REASON_SENTENCE[reason]} ` : ""}The Preview shows the new work without it.`
        : mainSuggested && reason !== undefined
          ? `Without them · ${REASON_WORDS[reason]}`
          : "Without them";

  return (
    <AskCard
      askId={askId}
      footer={state.kind === "waiting" ? null : <AskFooter state={state} />}
      kind="start"
      label="Starting point"
      line={!open ? undefined : places === undefined ? situation(choices) : placeSituation(places)}
      note={!open ? undefined : places === undefined ? leftWords(choices) : placeLeftWords(places)}
      notNowLabel={NOT_NEEDED}
      onNotNow={state.kind === "waiting" || state.kind === "working" ? notNow?.onPress : undefined}
      state={state.kind}
      title={
        places === undefined
          ? work === undefined
            ? `Where should ${mateName} start the new work?`
            : `Where should "${work}" start?`
          : work === undefined
            ? `Where should ${mateName} put the new work?`
            : `Where should "${work}" go?`
      }
      where={null}
    >
      {!open ? null : places !== undefined ? (
        <>
          <ul className="grid min-w-0 gap-1.5">
            {places.rows.map((row) => {
              const { title, line } = placeWords(row, places.why, places.gone);
              return (
                <Choice
                  answer={row.kind === "waiting" ? undefined : row.answer}
                  key={`${row.kind}:${row.kind === "main" ? 0 : row.number}`}
                  line={line}
                  onAnswer={onAnswer}
                  sending={sending}
                  suggested={false}
                  title={title}
                  waiting={row.kind === "waiting"}
                />
              );
            })}
          </ul>
          {failure === undefined ? null : (
            <Text role="status" render={<p />} variant="note">
              {failure}
            </Text>
          )}
        </>
      ) : (
        <>
          <ul className="grid min-w-0 gap-1.5">
            {rows.map((row) => (
              <Choice
                answer={row.answer}
                key={row.number}
                line={
                  single
                    ? `${row.suggested && reason !== undefined ? `${REASON_SENTENCE[reason]} ` : ""}The Preview shows both, and the new work merges after it.`
                    : [
                        (row.authorUserId === null ? undefined : author(row.authorUserId)) ??
                          "Author unknown",
                        `accepted ${clock(row.acceptedAt)}`,
                        ...(row.suggested && reason !== undefined ? [REASON_WORDS[reason]] : []),
                      ].join(" · ")
                }
                onAnswer={onAnswer}
                sending={sending}
                suggested={row.suggested}
                title={single ? "Build on it" : `Build on "${row.title}"`}
              />
            ))}
            <Choice
              answer="main"
              line={mainLine}
              onAnswer={onAnswer}
              sending={sending}
              suggested={mainSuggested && rows.length > 0}
              title="Start from the merged code"
            />
          </ul>
          {failure === undefined ? null : (
            <Text role="status" render={<p />} variant="note">
              {failure}
            </Text>
          )}
        </>
      )}
    </AskCard>
  );
}
