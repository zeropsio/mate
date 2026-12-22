/**
 * What a Mate waits on, answered under its row in its card's Needs you (`useWaitingAnswer`): the
 * ask the row's words name, drawn by the card its conversation draws where it has one, a question
 * with its choices and its field, an approval with what it would run, a plan with its text. Its
 * conversation is one press away only where nothing of it can be answered here.
 */
import { CheckIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { ProviderApprovalDecision } from "@t3tools/contracts";

import { cn } from "~/lib/utils";
import { mateDecision } from "~/zerops/mateDecision.logic";
import {
  useWaitingAnswer,
  useWaitingPlan,
  useWaitingQuestion,
  useWaitingStart,
  useWaitingStartCard,
  useWaitingVault,
} from "./useWaitingAnswer";
import type { WaitingMateItem } from "~/zerops/waiting.logic";

import { StartAsk } from "../../ask/StartAsk";
import { ApprovalCautions, CautionMark } from "../../chat/ApprovalCautions";
import { ApprovalDetail } from "../../chat/ApprovalDetail";
import { AskUnderRowContext, ConversationWatchContext } from "../../chat/conversationWatch";
import { ProposedPlanCard } from "../../chat/ProposedPlanCard";
import { recommendedOption } from "../../chat/recommendedOption";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { ComposerFrame } from "../../ui/composer-frame";
import { Failure } from "../../ui/failure";
import { Skeleton } from "../../ui/skeleton";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";
import { BoardAskCardContainer } from "../board/BoardAskCardContainer";
import { MirrorAskCardContainer } from "../mirror/MirrorAskCardContainer";
import { OriginAskCardContainer } from "../origin/OriginAskCardContainer";
import { VaultAskHome } from "../vault/VaultAskContainer";

type Waiting = ReturnType<typeof useWaitingAnswer>;
type Write = Waiting["write"];
type ThreadRef = NonNullable<Waiting["threadRef"]>;
type Ask = NonNullable<Waiting["ask"]>;
type Asked = Extract<Ask, { readonly kind: "question" }>["question"];

/** The way to the conversation: while it is read, and where the row cannot hold the answer. */
export function OpenConversation({
  onOpen,
  reading,
}: {
  readonly onOpen: () => void;
  /** What is still being read, its place drawn meanwhile. */
  readonly reading?: string | undefined;
}) {
  return (
    <div className="flex flex-col items-start gap-1.5">
      {reading === undefined ? null : (
        <Skeleton aria-label={reading} className="h-24 w-full" role="status" />
      )}
      <Button onClick={onOpen} size="sm" variant="secondary">
        Open its conversation
      </Button>
    </div>
  );
}

/** A waiting Mate's ask or plan under its row. */
export function MateAnswer({
  item,
  onOpen,
}: {
  readonly item: WaitingMateItem;
  readonly onOpen: () => void;
}) {
  const { mate } = item;
  const { ask, closed, reading, threadRef, watching, write } = useWaitingAnswer(mate);
  const other = (
    <OpenConversation
      onOpen={onOpen}
      reading={reading ? `Reading what ${mate.name} asks` : undefined}
    />
  );
  if (threadRef === null) return other;
  if (item.kind === "plan")
    return <PlanAnswer name={mate.name} other={other} threadRef={threadRef} write={write} />;
  if (ask === null) return other;
  return (
    <ConversationWatchContext value={watching}>
      <AskUnderRowContext value>
        <AskAnswer
          ask={ask}
          closed={closed}
          key={ask.requestId}
          name={mate.name}
          said={mate.text}
          threadRef={threadRef}
          watching={watching}
          write={write}
        />
      </AskUnderRowContext>
    </ConversationWatchContext>
  );
}

function AskAnswer({
  ask,
  closed,
  name,
  said,
  threadRef,
  watching,
  write,
}: {
  readonly ask: Ask;
  /** It was answered: its card stays, its presses do not. */
  readonly closed: boolean;
  readonly name: string;
  /** The row's words. */
  readonly said: string | undefined;
  readonly threadRef: ThreadRef;
  readonly watching: boolean;
  readonly write: Write;
}) {
  const { requestId } = ask;
  const { environmentId } = threadRef;
  const place = { environmentId, threadRef };
  switch (ask.kind) {
    case "origin":
      return <OriginAskCardContainer {...place} requestIds={[requestId]} />;
    case "mirror":
      return <MirrorAskCardContainer {...place} requestId={requestId} />;
    case "board":
      return <BoardAskCardContainer {...place} crewCard={false} requestId={requestId} />;
    case "vault":
      return <VaultAnswer {...place} requestId={requestId} write={write} />;
    case "start":
      return (
        <StartAnswer
          name={name}
          requestId={requestId}
          threadRef={threadRef}
          watching={watching}
          write={write}
        />
      );
    case "approval":
      return <ApprovalAnswer approval={ask.approval} closed={closed} name={name} write={write} />;
    case "question":
      return (
        <QuestionAnswer
          asked={ask.question}
          closed={closed}
          name={name}
          said={said}
          threadRef={threadRef}
          write={write}
        />
      );
  }
}

function VaultAnswer({
  requestId,
  write,
  ...place
}: {
  readonly environmentId: ThreadRef["environmentId"];
  readonly threadRef: ThreadRef;
  readonly requestId: string;
  readonly write: Write;
}) {
  const asked = useWaitingVault(write, requestId);
  return asked === null ? null : <VaultAskHome {...place} asked={asked} />;
}

/** Which version the Mate starts from, as its conversation asks its owner. */
function StartAnswer({
  requestId,
  ...place
}: Omit<Parameters<typeof useWaitingStartCard>[0], "ask"> & { readonly requestId: string }) {
  const ask = useWaitingStart(place.write, requestId);
  return ask === null ? null : <StartCard {...place} ask={ask} />;
}

function StartCard(start: Parameters<typeof useWaitingStartCard>[0]) {
  return <StartAsk {...useWaitingStartCard(start)} />;
}

/** Under the presses: whose wait it is, or why nothing went. */
function ActSaid({ write }: { readonly write: Write }) {
  const { failure, line } = write.act.view;
  if (failure !== null)
    return <Failure className="basis-full" cause={failure} role="status" size="line" />;
  return line === null ? null : (
    <Text className="basis-full" role="status" variant="remark">
      {line}
    </Text>
  );
}

/** A press's words: the act's working word on the press that sent it. */
function PressWords({
  children,
  which,
  write,
}: {
  readonly children: string;
  readonly which: string;
  readonly write: Write;
}): ReactNode {
  const { view, which: pressed } = write.act;
  if (!view.busy || pressed !== which) return children;
  return <span className={cn(view.cue && "animate-clock-breathe")}>{view.word}</span>;
}

/** What the Mate would run, read before it is allowed, with the choices its conversation gives. */
function ApprovalAnswer({
  approval,
  closed,
  name,
  write,
}: {
  readonly approval: Extract<Ask, { readonly kind: "approval" }>["approval"];
  readonly closed: boolean;
  readonly name: string;
  readonly write: Write;
}) {
  const decision = mateDecision({
    name,
    kind: "approval",
    read: true,
    approvals: [approval],
    userInputs: [],
    failure: undefined,
  });
  if (decision?.kind !== "approval") return null;
  return (
    <>
      {decision.detail ? (
        <div className="flex min-w-0 flex-col gap-1">
          <ApprovalDetail
            compact
            label={decision.title}
            prose={approval.requestKind === "mcp-elicitation"}
            text={decision.detail}
          />
        </div>
      ) : null}
      <ApprovalCautions
        className="grid gap-1"
        options={decision.choices.map((choice) => ({ ...choice, decision: choice.value }))}
      />
      <div className="flex flex-wrap gap-1.5">
        {decision.choices.map(({ label, primary, value, warning }) => (
          <Button
            aria-description={warning}
            disabled={closed || write.act.view.busy}
            key={value}
            onClick={() =>
              write.decide(decision.requestId, value as ProviderApprovalDecision, value)
            }
            variant={primary ? "primary" : "secondary"}
          >
            {warning === undefined ? null : <CautionMark />}
            <PressWords which={value} write={write}>
              {label}
            </PressWords>
          </Button>
        ))}
        <ActSaid write={write} />
      </div>
    </>
  );
}

/** Where an answer is written: it grows with its words, Enter sends and Shift+Enter breaks the line. */
function AnswerField({
  autoFocus = false,
  disabled = false,
  held,
  label,
  onEscape,
  onType,
  placeholder,
  send,
  value,
}: {
  readonly autoFocus?: boolean;
  readonly disabled?: boolean;
  readonly held: boolean;
  readonly label: string;
  readonly onEscape?: (() => void) | undefined;
  readonly onType: (words: string) => void;
  readonly placeholder: string;
  /** Its Send, at its end; none where one Send takes several fields. */
  readonly send: ReactNode;
  readonly value: string;
}) {
  return (
    <ComposerFrame size="card">
      <Textarea
        aria-label={label}
        autoFocus={autoFocus}
        className="flex-1"
        disabled={disabled}
        onChange={(event) => onType(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && onEscape !== undefined) {
            event.stopPropagation();
            onEscape();
          } else if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        placeholder={placeholder}
        readOnly={held}
        rows={1}
        size="line"
        value={value}
      />
      {send}
    </ComposerFrame>
  );
}

const plain = (words: string | undefined) => words?.replace(/\s+/g, " ").trim();

/** A question with its choices and its field already open; several go together by one Send. */
function QuestionAnswer({
  asked,
  closed,
  name,
  said,
  threadRef,
  write,
}: {
  readonly asked: Asked;
  readonly closed: boolean;
  readonly name: string;
  readonly said: string | undefined;
  readonly threadRef: ThreadRef;
  readonly write: Write;
}) {
  const question = useWaitingQuestion({ asked, closed, threadRef, write });
  const send = (
    <Button
      disabled={!question.ready}
      {...(question.atOnce ? { size: "sm" as const } : {})}
      type="submit"
    >
      <PressWords which="send" write={write}>
        Send
      </PressWords>
    </Button>
  );
  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        question.submit();
      }}
    >
      {asked.questions.map((each) => (
        <div className="grid min-w-0 gap-2" key={each.id}>
          {plain(each.question) === plain(said) ? null : (
            <p className="text-body whitespace-pre-line">{each.question}</p>
          )}
          <QuestionOptions
            held={question.held}
            name={name}
            onPick={(value) => question.pick(each, value)}
            question={each}
            selected={(value) => question.selected(each, value)}
          />
          {each.allowCustomAnswer === false ? null : (
            <AnswerField
              disabled={question.answered}
              held={question.held}
              label={`Answer ${name}`}
              onType={(words) => question.type(each, words)}
              placeholder={each.options.length > 0 ? "Or in your words" : `Answer ${name}`}
              send={question.atOnce ? send : null}
              value={question.typed(each)}
            />
          )}
        </div>
      ))}
      <div className="flex flex-wrap gap-1.5 empty:hidden">
        {question.atOnce ? null : send}
        <ActSaid write={write} />
      </div>
    </form>
  );
}

/** A question's choices, each a tile that is the whole press, as a start question's are. */
function QuestionOptions({
  held,
  name,
  onPick,
  question,
  selected,
}: {
  readonly held: boolean;
  readonly name: string;
  readonly onPick: (value: string) => void;
  readonly question: Asked["questions"][number];
  readonly selected: (value: string) => boolean;
}) {
  if (question.options.length === 0) return null;
  return (
    <div className="grid gap-1.5">
      {question.multiSelect ? (
        <Text render={<p />} variant="remark">
          Select one or more options.
        </Text>
      ) : null}
      {question.options.map((option) => {
        const value = option.value ?? option.label;
        const { recommended, words } = recommendedOption(option.label);
        return (
          <Card
            key={value}
            picked={selected(value)}
            pressable
            render={
              <button
                aria-pressed={selected(value)}
                disabled={held}
                onClick={() => onPick(value)}
                type="button"
              />
            }
            size="sm"
            variant="well"
          >
            <span className="flex items-start gap-2">
              <span className="min-w-0 flex-1 text-body font-medium">
                {words}
                {recommended ? (
                  <span className="ms-2 font-normal text-muted-foreground">{`${name}'s pick`}</span>
                ) : null}
              </span>
              {selected(value) ? (
                <CheckIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-primary" />
              ) : null}
            </span>
            {option.description && option.description !== option.label ? (
              <Text render={<span />} variant="remark">
                {option.description}
              </Text>
            ) : null}
          </Card>
        );
      })}
    </div>
  );
}

/** A plan with its text: accepted to be built, or sent back with what to change. */
function PlanAnswer({
  name,
  other,
  threadRef,
  write,
}: {
  readonly name: string;
  /** What stands where no plan is read. */
  readonly other: ReactNode;
  readonly threadRef: ThreadRef;
  readonly write: Write;
}) {
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState("");
  const plan = useWaitingPlan(threadRef, write);
  if (plan === null) return other;
  const label = `Tell ${name} what to change`;
  return (
    <>
      <ProposedPlanCard {...plan.card} />
      {replying ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim() !== "" && !plan.held) plan.change(text.trim());
          }}
        >
          <AnswerField
            autoFocus
            held={plan.held}
            label={label}
            onEscape={() => setReplying(false)}
            onType={setText}
            placeholder={label}
            send={
              <Button disabled={plan.held || text.trim() === ""} size="sm" type="submit">
                <PressWords which="reply" write={write}>
                  Send
                </PressWords>
              </Button>
            }
            value={text}
          />
        </form>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          <Button disabled={plan.held} onClick={plan.accept}>
            <PressWords which="approve" write={write}>
              {WORK_PRESS_WORDS.accept}
            </PressWords>
          </Button>
          <Button disabled={plan.held} onClick={() => setReplying(true)} variant="secondary">
            {WORK_PRESS_WORDS.change(name)}
          </Button>
        </div>
      )}
      <ActSaid write={write} />
    </>
  );
}
