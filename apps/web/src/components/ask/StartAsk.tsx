import type { StartAnswer, StartAskValue } from "@t3tools/contracts";

import { Badge } from "../ui/badge";
import { Card } from "../ui/card";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { AskCard, AskFooter } from "./AskCard";
import type { AskState } from "./ask.logic";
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
}: {
  readonly answer: StartAnswer;
  readonly title: string;
  readonly line: string | undefined;
  readonly suggested: boolean;
  readonly sending: StartAnswer | undefined;
  readonly onAnswer: ((answer: StartAnswer) => void) | undefined;
}) {
  const words = (
    <span className="grid min-w-0 gap-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <Text className="min-w-0 truncate" render={<span />} variant="heading">
          {title}
        </Text>
        {suggested ? <Badge tone="info">Suggested</Badge> : null}
        {sending === answer ? (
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
      {onAnswer === undefined ? (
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
    return rows.length === 1
      ? `"${only.title}" is accepted but not merged yet.`
      : `${rows.length} changes are accepted but not merged yet.`;
  const [left] = gone;
  if (left === undefined) return "Nothing accepted waits to be merged.";
  if (gone.length > 1) return "The accepted changes merged or closed, so only main is left.";
  return left.merged
    ? `"${left.title}" has merged, so main has it.`
    : `"${left.title}" is no longer open, so only main is left.`;
}

/** An offered change that left while other choices stay: one quiet line under them. */
function leftWords({ rows, gone }: Choices): string | undefined {
  if (rows.length === 0 || gone.length === 0) return undefined;
  return gone
    .map(({ title, merged }) =>
      merged ? `"${title}" has merged, so main has it.` : `"${title}" is no longer open.`,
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
}: {
  readonly ask: StartAskValue;
  readonly askId: string;
  readonly mateName: string;
  readonly choices: Choices;
  readonly standing:
    | { readonly kind: "open"; readonly unavailable?: string }
    | { readonly kind: "answered"; readonly answer: string }
    | { readonly kind: "closed" };
  readonly author: (id: string) => string | undefined;
  readonly clock: (iso: string) => string;
  /** The answer on its way to the Mate: its row spins and every row holds. */
  readonly sending?: StartAnswer | undefined;
  readonly failure?: string | undefined;
  readonly onAnswer?: ((answer: StartAnswer) => void) | undefined;
}) {
  const { rows, reason, mainSuggested, work } = choices;
  const single = rows.length === 1;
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
            words: answered.kind === "main" ? "Start from main" : `Build on "${answered.title}"`,
          }
      : standing.kind === "closed"
        ? { kind: "replaced", words: "The question closed without an answer" }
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
      density="full"
      footer={state.kind === "waiting" ? null : <AskFooter density="full" state={state} />}
      kind="start"
      label="Starting point"
      line={situation(choices)}
      note={leftWords(choices)}
      state={state.kind}
      subject={work === undefined ? "Where to start" : `Where "${work}" starts`}
      title={
        work === undefined
          ? `Where should ${mateName} start the new work?`
          : `Where should "${work}" start?`
      }
      where={null}
    >
      {standing.kind !== "open" ? null : (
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
              title="Start from main"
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
