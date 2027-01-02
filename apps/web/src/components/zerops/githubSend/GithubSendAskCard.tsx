/**
 * The Mate asks the person to send one change to GitHub once, on the ask card: the verb and the
 * change, the agent's why, and — while it waits — where it goes (the picker's account and
 * repository choice), the branch it goes to in an editable field, the pull request's title and,
 * at a press, its description as the markdown it becomes on GitHub. One main press, "Open pull
 * request", whose progress stands inside it; Not now under ··· as on every ask. Sent, it links
 * the pull request. A refused send stands under the choice with the press offered again. Props
 * only: the container reads the engine's record, HQ and GitHub's accounts, and presses.
 */
import { ArrowUpRightIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

import ChatMarkdown from "../../ChatMarkdown";
import { AskCard, AskFooter } from "../../ask/AskCard";
import { NOT_NOW } from "../../ask/ask.logic";
import { Button, InlineButton } from "../../ui/button";
import { Card } from "../../ui/card";
import { Field, FieldLabel } from "../../ui/field";
import { Input } from "../../ui/input";
import { Text } from "../../ui/text";
import {
  GITHUB_SEND_ONCE,
  type GithubSendCard,
  OPEN_PULL_REQUEST,
  githubSendAskTitle,
  sentPullRequestWords,
} from "./githubSendAsk.logic";

interface GithubSendAskCardProps {
  /** The ask's request: what the indicator's row lands on. */
  readonly askId: string;
  readonly repo: string;
  readonly change: number;
  /** The pull request's title and description, as the agent wrote them. */
  readonly title: string;
  readonly body: string;
  readonly reason: string | null;
  readonly mateName: string;
  /** Where the card stands (`githubSendAskState`). */
  readonly card: GithubSendCard;
  /** Where the change goes: the picker's account and repository choice, while it waits. */
  readonly choice: ReactNode;
  /** The branch on GitHub, as the field holds it. */
  readonly branch: string;
  readonly onBranch: (branch: string) => void;
  /** A GitHub repository is picked and a branch named: the press may go. */
  readonly ready: boolean;
  readonly onSend: () => void;
  readonly onNotNow: () => void;
  /** The engine refused the answer: tells it again. */
  readonly onRetry: () => void;
  /** Its presses are HQ's: an Owner or Admin sends it from a conversation they only read. */
  readonly readerPresses?: boolean;
  /** Where the description opens: a design page's state. */
  readonly described?: boolean;
}

/** The faces that show what the press needs: the choice, the branch and the pull request. */
const FORM_FACES = new Set<GithubSendCard["face"]>(["reading", "waiting", "failed", "sending"]);

export function GithubSendAskCard(props: GithubSendAskCardProps) {
  const { card, readerPresses = false } = props;
  const { face, state, pullRequest } = card;
  const branchId = useId();
  const [described, setDescribed] = useState(props.described ?? false);
  const sending = face === "sending";
  const form = FORM_FACES.has(face);
  const notNow = readerPresses ? null : (
    <Button onClick={props.onNotNow} size="md" variant="ghost">
      {NOT_NOW}
    </Button>
  );
  const action =
    state.kind === "failed" ? (
      <Button onClick={props.onRetry} size="md" variant="secondary">
        Try again
      </Button>
    ) : state.kind === "othersToAnswer" ? (
      notNow
    ) : state.kind === "done" && pullRequest !== null ? (
      <InlineButton render={<a href={pullRequest.url} rel="noreferrer" target="_blank" />}>
        {sentPullRequestWords(pullRequest.number)}
        <ArrowUpRightIcon aria-hidden="true" />
      </InlineButton>
    ) : undefined;
  return (
    <div data-github-send-request={props.repo} data-github-send-face={face}>
      <AskCard
        askId={props.askId}
        footer={
          <AskFooter
            action={action}
            main={
              form
                ? {
                    label: OPEN_PULL_REQUEST,
                    onPress: props.onSend,
                    disabled: !props.ready,
                    waitsFor: face === "reading" ? "Reading GitHub" : undefined,
                  }
                : null
            }
            readerPresses={readerPresses}
            state={state}
          />
        }
        kind="github-send"
        note={form ? GITHUB_SEND_ONCE : undefined}
        // Not now is the Mate's own person's: it is said to the Mate.
        onNotNow={readerPresses ? undefined : props.onNotNow}
        readerPresses={readerPresses}
        state={state.kind}
        title={githubSendAskTitle(props.change)}
        where={{ scope: "project", detail: props.repo }}
        why={props.reason === null ? null : { who: props.mateName, words: props.reason }}
      >
        {form ? (
          <div className="grid min-w-0 gap-3" data-github-send-form="">
            {props.choice}
            {card.refusal === null ? null : (
              <Text render={<p />} role="alert" variant="error">
                {card.refusal}
              </Text>
            )}
            <Field>
              <FieldLabel htmlFor={branchId}>Branch</FieldLabel>
              <Input
                autoCapitalize="off"
                autoComplete="off"
                disabled={sending}
                id={branchId}
                maxLength={255}
                nativeInput
                onChange={(event) => props.onBranch(event.currentTarget.value)}
                size="sm"
                spellCheck={false}
                value={props.branch}
              />
            </Field>
            <div className="grid min-w-0 gap-1">
              <Text render={<p />} variant="label">
                Title
              </Text>
              <Text render={<p />} variant="heading">
                {props.title}
              </Text>
              {props.body.trim() === "" ? null : (
                <div>
                  <InlineButton
                    aria-expanded={described}
                    onClick={() => setDescribed((open) => !open)}
                    tone="muted"
                  >
                    {described ? "Hide description" : "Description"}
                  </InlineButton>
                </div>
              )}
              {described && props.body.trim() !== "" ? (
                <Card size="sm" variant="inset">
                  <ChatMarkdown cwd={undefined} text={props.body} variant="remark" />
                </Card>
              ) : null}
            </div>
          </div>
        ) : null}
      </AskCard>
    </div>
  );
}
