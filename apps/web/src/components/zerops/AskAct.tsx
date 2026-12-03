import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { boardWaits, type BoardWait, type BoardWaitsRead } from "@t3tools/client-runtime/data";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { BOARD_MESSAGE_MAX } from "@t3tools/shared/hqIntake";
import { useNavigate } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { useContext, useMemo, useState } from "react";

import { buildThreadRouteParams } from "~/threadRoutes";
import { useAccountDataOptional } from "~/zerops/accountData";
import { onAccountLifetimeClose } from "~/zerops/accountLifetime";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useAppTaskStops, useTaskAnswer } from "~/zerops/useTaskSourceSettings";
import type { AskAction, AskConversation } from "~/zerops/waiting.logic";
import { showWaitingAskInThread } from "../ask/askReveal";
import { Button } from "../ui/button";
import { ComposerFrame } from "../ui/composer-frame";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { Textarea } from "../ui/textarea";
import { boardAnswerState } from "./board/boardAsk.logic";

type Drafts = ReadonlyMap<string, string>;
const emptyDrafts: Drafts = new Map();
const noDrafts = Atom.make(emptyDrafts);
const draftHolders = new WeakMap<Atom.Atom<BoardWaitsRead>, Atom.Writable<Drafts>>();
const answerKey = (wait: BoardWait) => JSON.stringify([wait.appId, wait.taskId, wait.at]);

function useAnswerDraft(wait: BoardWait) {
  const account = useAccountDataOptional();
  const registry = useContext(RegistryContext);
  const waits = account?.orgId == null ? null : account.data.project(boardWaits, account.orgId);
  let holder = waits === null ? noDrafts : draftHolders.get(waits);
  if (holder === undefined && waits !== null) {
    holder = Atom.keepAlive(Atom.make(emptyDrafts));
    draftHolders.set(waits, holder);
  }
  const drafts = holder ?? noDrafts;
  const key = answerKey(wait);
  const draft = useMemo(() => Atom.make((get) => get(drafts).get(key) ?? ""), [drafts, key]);
  const text = useAtomValue(draft);
  const setText = (next: string) => {
    if (waits === null) return;
    const before = registry.get(drafts);
    const after = new Map(before);
    if (next === "") after.delete(key);
    else after.set(key, next);
    registry.set(drafts, after);
    if (before.size !== 0 || after.size === 0) return;

    // The HQ recipient/revision owns the draft's lifetime, even with no ask surface mounted.
    const stop = registry.subscribe(waits, ({ asksYou }) => {
      const current = registry.get(drafts);
      const active = new Set(asksYou.map(answerKey));
      const kept = new Map([...current].filter(([id]) => active.has(id)));
      if (kept.size !== current.size) registry.set(drafts, kept);
    });
    const onClear = registry.subscribe(drafts, (current) => {
      if (current.size === 0) {
        stop();
        onClear();
        stopOnClose();
      }
    });
    const stopOnClose = onAccountLifetimeClose(() => registry.set(drafts, emptyDrafts));
  };
  return [text, setText] as const;
}

interface AskActProps {
  readonly act: AskAction;
  readonly onPress?: ((from: HTMLElement) => void) | undefined;
  readonly onOpen?: (() => void) | undefined;
  readonly variant?: "primary" | "secondary" | "ghost" | undefined;
  readonly ariaLabel?: string | undefined;
}

/** Renders the way HQ's recipient can act on this ask. */
export function AskAct({ act, onPress, onOpen, variant, ariaLabel }: AskActProps) {
  switch (act.kind) {
    case "answer":
      return <TaskAnswer label={act.label} wait={act.wait} />;
    case "conversation":
      return (
        <OpenConversation
          ariaLabel={ariaLabel}
          label={act.label}
          onOpen={onOpen}
          target={act.target}
          variant={variant ?? "secondary"}
        />
      );
    case "door":
    case "press": {
      if (act.kind === "press" && act.held !== undefined)
        return <StopHeldTask label={act.label} wait={act.held} />;
      const words = act.kind === "press" ? act.words : undefined;
      const button = (
        <Button
          aria-label={ariaLabel ?? words ?? act.label}
          onClick={(event) => onPress?.(event.currentTarget)}
          size="sm"
          variant={variant ?? "secondary"}
        >
          {act.label}
        </Button>
      );
      // A button that shortens its press keeps the full words in reach.
      return words === undefined ? (
        button
      ) : (
        <Tooltip>
          <TooltipTrigger render={button} />
          <TooltipPopup side="bottom">{words}</TooltipPopup>
        </Tooltip>
      );
    }
  }
}

function OpenConversation({
  target,
  label,
  onOpen,
  variant,
  ariaLabel,
}: Pick<AskActProps, "onOpen" | "variant" | "ariaLabel"> & {
  readonly target: AskConversation;
  readonly label: string;
}) {
  const openMate = useOpenMate();
  const navigate = useNavigate();
  return (
    <Button
      aria-label={ariaLabel ?? label}
      onClick={() => {
        onOpen?.();
        if (target.environmentId === undefined || target.threadId === undefined) {
          openMate(target, (thread) => showWaitingAskInThread(thread, target.turnId));
          return;
        }
        const thread = scopeThreadRef(
          target.environmentId as EnvironmentId,
          target.threadId as ThreadId,
        );
        showWaitingAskInThread(thread, target.turnId);
        void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(thread) });
      }}
      size="sm"
      variant={variant ?? "secondary"}
    >
      {label}
    </Button>
  );
}

function TaskAnswer({ label, wait }: { readonly label: string; readonly wait: BoardWait }) {
  const [text, setText] = useAnswerDraft(wait);
  const { action, send } = useTaskAnswer(wait);
  const state = boardAnswerState(action, wait.at);
  const pending = state.kind === "sending" || state.kind === "sent";
  return (
    <form
      className="grid min-w-0 gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending && text.trim() !== "") send?.(text.trim());
      }}
    >
      <ComposerFrame size="card">
        <Textarea
          aria-label="Your answer"
          className="flex-1"
          disabled={pending}
          maxLength={BOARD_MESSAGE_MAX}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Your answer"
          rows={1}
          size="line"
          value={text}
        />
        <Button disabled={send === null || pending || text.trim() === ""} size="sm" type="submit">
          {label}
        </Button>
      </ComposerFrame>
      {state.kind === "refused" ? (
        <Text render={<p />} role="alert" variant="error">
          {state.words}
        </Text>
      ) : state.kind === "sending" || state.kind === "sent" ? (
        <Text render={<p />} role="status" variant="note">
          {state.kind === "sent" ? "Sent" : "Sending…"}
        </Text>
      ) : null}
    </form>
  );
}

function StopHeldTask({ label, wait }: { readonly label: string; readonly wait: BoardWait }) {
  const [confirm, setConfirm] = useState(false);
  const { stop, stops } = useAppTaskStops(wait.appId, [wait.taskId]);
  const action = stops[wait.taskId];
  return confirm ? (
    <div className="grid gap-1.5">
      <Text render={<p />} variant="description">
        Stop {wait.title}?
      </Text>
      <div className="flex gap-2">
        <Button onClick={() => setConfirm(false)} size="sm" variant="secondary">
          Keep task
        </Button>
        <Button
          disabled={action?.kind === "working" || action?.kind === "done"}
          onClick={() => stop(wait.taskId)}
          size="sm"
          variant="destructive"
        >
          {action?.kind === "working" ? "Stopping…" : label}
        </Button>
      </div>
      {action?.kind === "failed" || action?.kind === "unresolved" ? (
        <Text render={<p />} role="alert" variant="error">
          {action.words}
        </Text>
      ) : null}
    </div>
  ) : (
    <Button onClick={() => setConfirm(true)} size="sm">
      {label}
    </Button>
  );
}
