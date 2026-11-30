import { startChangeAnswer, type StartAnswer } from "@t3tools/contracts";
import type { ReactNode } from "react";

import { Button } from "../ui/button";
import { List } from "../ui/list";
import { Text } from "../ui/text";
import { AskCard, AskFooter } from "./AskCard";
import type { AskState } from "./ask.logic";
import type { startAskRows } from "./startAsk.logic";

type Choices = ReturnType<typeof startAskRows>;
type Recommendation = Choices["main"];

function Likely({ likely, reasonKey }: Recommendation) {
  if (!likely) return null;
  return (
    <Text render={<p />} variant="note">
      {reasonKey === "same-files"
        ? "Likely: the new work touches the same files."
        : reasonKey === "nothing-in-common"
          ? "Likely: nothing in common."
          : "Likely"}
    </Text>
  );
}

function Choice({
  answer,
  label,
  detail,
  recommendation,
  busy,
  onAnswer,
}: {
  readonly answer: StartAnswer;
  readonly label: string;
  readonly detail?: ReactNode;
  readonly recommendation?: Recommendation;
  readonly busy: boolean;
  readonly onAnswer: ((answer: StartAnswer) => void) | undefined;
}) {
  return (
    <li className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 py-1.5">
      <div className="min-w-0">
        {detail ??
          (onAnswer === undefined ? (
            <Text render={<p />} variant="label">
              {label}
            </Text>
          ) : null)}
        {recommendation === undefined ? null : <Likely {...recommendation} />}
      </div>
      {onAnswer === undefined ? null : (
        <Button disabled={busy} onClick={() => onAnswer(answer)} size="sm" variant="secondary">
          {label}
        </Button>
      )}
    </li>
  );
}

export function StartAsk({
  askId,
  mateName,
  choices,
  standing,
  author,
  clock,
  busy = false,
  failure,
  onAnswer,
}: {
  readonly askId: string;
  readonly mateName: string;
  readonly choices: Choices;
  readonly standing:
    | { readonly kind: "open"; readonly unavailable?: string }
    | { readonly kind: "answered"; readonly answer: string }
    | { readonly kind: "closed" };
  readonly author: (id: string) => string | undefined;
  readonly clock: (iso: string) => string;
  readonly busy?: boolean;
  readonly failure?: string | undefined;
  readonly onAnswer?: ((answer: StartAnswer) => void) | undefined;
}) {
  const single = choices.shape === "one" ? choices.rows[0]?.title : undefined;
  const moved = choices.rows.filter((row) => row.moved).map((row) => `"${row.title}"`);
  const question = `Which version should ${mateName} start from?`;
  const title =
    choices.shape === "moved"
      ? choices.confirmed
        ? `${new Intl.ListFormat("en").format(moved)} changed while you were choosing.`
        : "Choices could not be confirmed."
      : single === undefined
        ? question
        : `"${single}" is accepted but not merged yet. Should the new work include it?`;
  const selected =
    standing.kind === "answered"
      ? choices.rows.find((row) => startChangeAnswer(row) === standing.answer)
      : undefined;
  const state: AskState =
    standing.kind === "answered"
      ? {
          kind: "done",
          told: null,
          words:
            selected !== undefined
              ? `Build on "${selected.title}"`
              : standing.answer === "again"
                ? "Asked to see the choices again"
                : "Start from main",
        }
      : standing.kind === "closed"
        ? { kind: "replaced", words: "The question closed without an answer" }
        : standing.unavailable === undefined
          ? { kind: "waiting" }
          : { kind: "othersToAnswer", words: standing.unavailable };

  return (
    <AskCard
      askId={askId}
      density="full"
      footer={state.kind === "waiting" ? null : <AskFooter density="full" state={state} />}
      kind="start"
      label="Starting point"
      state={state.kind}
      subject="Where to start"
      title={standing.kind === "open" ? title : question}
      where={null}
    >
      {standing.kind !== "open" ? null : (
        <>
          <List render={<ul />}>
            {choices.answers.map((answer, index) => {
              if (answer === "again") {
                return (
                  <Choice
                    answer={answer}
                    busy={busy}
                    key={answer}
                    label="Show the choices again"
                    onAnswer={onAnswer}
                  />
                );
              }
              if (answer === "main") {
                return (
                  <Choice
                    answer={answer}
                    busy={busy}
                    key={answer}
                    label="Start from main"
                    detail={
                      single === undefined ? undefined : (
                        <Text render={<p />} variant="note">
                          The new draft leaves out &quot;{single}&quot;. After you accept it, the
                          Preview shows the new work without it.
                        </Text>
                      )
                    }
                    onAnswer={onAnswer}
                    recommendation={choices.main}
                  />
                );
              }
              const row = choices.rows[index];
              if (row === undefined) return null;
              return (
                <Choice
                  answer={answer}
                  busy={busy}
                  key={answer}
                  label={`Build on "${row.title}"`}
                  detail={
                    single === undefined ? (
                      <Text render={<p />} variant="note">
                        {row.title} ·{" "}
                        {(row.authorUserId === null ? undefined : author(row.authorUserId)) ??
                          "Author unknown"}{" "}
                        · accepted {clock(row.acceptedAt)}
                      </Text>
                    ) : (
                      <Text render={<p />} variant="note">
                        The new draft contains it. The Preview will show both. It can merge after
                        &quot;{row.title}&quot;.
                      </Text>
                    )
                  }
                  onAnswer={onAnswer}
                  recommendation={row}
                />
              );
            })}
          </List>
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
