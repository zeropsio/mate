/**
 * The Mate asks the person to send one change to GitHub once, on the ask card: the verb and the
 * change, the agent's why, and — while it waits — three groups: where it goes (the picker's account
 * and repository choice), the branch it goes to in an editable field, and the pull request's text
 * as one quiet block (its title, the start of its description, and a press that shows all of it as
 * the markdown it becomes on GitHub). One main press, "Open pull request", whose progress stands
 * inside it; Not now under ··· as on every ask. With no GitHub account added yet, or at the
 * choice's Add account, the card holds the picker's own step that adds one instead. Sent, it links
 * the pull request, then who and when. A refused send stands over the press, which is offered
 * again. Props only: the container reads the engine's record, HQ and GitHub's accounts,
 * and presses.
 */
import { messageWords } from "@t3tools/shared/messagePreview";
import { ArrowUpRightIcon } from "lucide-react";
import { type ComponentProps, type ReactNode, useId, useState } from "react";

import ChatMarkdown from "../../ChatMarkdown";
import { AskCard, AskFooter } from "../../ask/AskCard";
import { NOT_NOW } from "../../ask/ask.logic";
import { Button, InlineButton } from "../../ui/button";
import { Card } from "../../ui/card";
import { Field, FieldLabel } from "../../ui/field";
import { Input } from "../../ui/input";
import { InlineFold } from "../../ui/opens";
import { Text } from "../../ui/text";
import { GithubAccountTrip, GithubConnectReading } from "../github/GithubConnectPicker";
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
  /** The picker's own step that adds a GitHub account, while the card stands on it; else `null`. */
  readonly trip: Omit<ComponentProps<typeof GithubAccountTrip>, "footerEnd"> | null;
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
  /** Where the whole description stands open: a design page's state. */
  readonly described?: boolean;
}

/** The faces that show what the press needs: the choice, the branch and the pull request. */
const FORM_FACES = new Set<GithubSendCard["face"]>(["waiting", "failed", "sending"]);

/** The description's first paragraph, without the headings over it: the preview runs no list together. */
const openingOf = (description: string): string =>
  messageWords(
    description
      .replace(/^\s{0,3}#{1,6}\s.*$/gmu, "")
      .trim()
      .split(/\n\s*\n/u)[0] ?? "",
  );

export function GithubSendAskCard(props: GithubSendAskCardProps) {
  const { card, readerPresses = false } = props;
  const { face, state, pullRequest } = card;
  const branchId = useId();
  const [described, setDescribed] = useState(props.described ?? false);
  const sending = face === "sending";
  const form = FORM_FACES.has(face);
  // Not now is the Mate's own person's, under ···; one who only reads along presses it here.
  const readerNotNow = readerPresses ? (
    <Button onClick={props.onNotNow} size="md" variant="ghost">
      {NOT_NOW}
    </Button>
  ) : undefined;
  const footsItself = face === "reading" || face === "account";
  const action =
    state.kind === "failed" ? (
      <Button onClick={props.onRetry} size="md" variant="secondary">
        Try again
      </Button>
    ) : state.kind === "done" && pullRequest !== null ? (
      <>
        <InlineButton render={<a href={pullRequest.url} rel="noreferrer" target="_blank" />}>
          {sentPullRequestWords(pullRequest.number)}
          <ArrowUpRightIcon aria-hidden="true" />
        </InlineButton>
        {state.words === null ? null : <Text variant="remark">· {state.words}</Text>}
      </>
    ) : undefined;
  const description = props.body.trim();
  return (
    <div data-github-send-request={props.repo} data-github-send-face={face}>
      <AskCard
        askId={props.askId}
        footer={
          footsItself ? null : (
            <AskFooter
              action={action}
              main={
                form
                  ? { label: OPEN_PULL_REQUEST, onPress: props.onSend, disabled: !props.ready }
                  : null
              }
              readerPresses={readerPresses}
              // Done: the link and who say it; the line above them says nothing twice.
              state={state.kind === "done" ? { ...state, words: null } : state}
            />
          )
        }
        kind="github-send"
        // Someone else's to answer, it still unfolds and keeps Not now under ···, as a waiting ask.
        mayWithdraw={state.kind === "othersToAnswer"}
        note={form ? GITHUB_SEND_ONCE : undefined}
        onNotNow={readerPresses ? undefined : props.onNotNow}
        readerPresses={readerPresses}
        state={state.kind}
        title={githubSendAskTitle(props.change)}
        where={{ scope: "project", detail: props.repo }}
        why={props.reason === null ? null : { who: props.mateName, words: props.reason }}
      >
        {face === "reading" ? <GithubConnectReading footerEnd={readerNotNow} /> : null}
        {face === "account" && props.trip !== null ? (
          <GithubAccountTrip {...props.trip} footerEnd={readerNotNow} />
        ) : null}
        {form ? (
          <div className="grid min-w-0 gap-6" data-github-send-form="">
            <div className="grid min-w-0 gap-2">{props.choice}</div>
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
            <Card size="sm" variant="inset">
              <div className="grid min-w-0 gap-1" data-github-send-text="">
                <Text render={<p />} variant="heading">
                  {props.title}
                </Text>
                {description === "" ? null : described ? (
                  <ChatMarkdown cwd={undefined} text={description} variant="remark" />
                ) : (
                  <Text className="line-clamp-2" render={<p />} variant="remark">
                    {openingOf(description)}
                  </Text>
                )}
                {description === "" ? null : (
                  <div>
                    <InlineFold open={described} onClick={() => setDescribed((open) => !open)}>
                      {described ? "Show less" : "Show the whole description"}
                    </InlineFold>
                  </div>
                )}
              </div>
            </Card>
            {card.refusal === null ? null : (
              <Text render={<p />} role="alert" variant="error">
                {card.refusal}
              </Text>
            )}
          </div>
        ) : null}
      </AskCard>
    </div>
  );
}
