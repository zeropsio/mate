import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { questionHead } from "./questionDraft.logic";
import { recommendedOption } from "./recommendedOption";
import type { ApprovalRequestId } from "@t3tools/contracts";
import { memo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { PendingUserInput } from "../../session-logic";
import {
  derivePendingUserInputProgress,
  type PendingUserInputDraftAnswer,
} from "../../pendingUserInput";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { cn } from "~/lib/utils";
import { isEditableFocused } from "~/lib/editableFocus";
import { Button } from "../ui/button";
import { Kbd } from "../ui/kbd";
import { Row } from "../ui/row";

import { NOT_NOW } from "../ask/ask.logic";
import { AskDock } from "../ask/AskCard";
import { SCROLLING_TEXT_CLASS } from "./ApprovalDetail";
import { ComposerAskMark } from "./ComposerAsk";
import { Text } from "~/components/ui/text";

/**
 * What a keystroke means for the option list, or undefined when the card should
 * not claim the key.
 *
 * Exported and pure so the rules are tested directly: this card is rendered by
 * `renderToStaticMarkup` in tests, which cannot press a key.
 */
function pendingUserInputKeyAction(
  key: string,
  optionCount: number,
  highlightedIndex: number,
): { readonly type: "move" | "select"; readonly index: number } | undefined {
  if (optionCount <= 0) {
    return undefined;
  }
  if (key === "ArrowDown" || key === "ArrowUp") {
    const step = key === "ArrowDown" ? 1 : -1;
    return {
      type: "move",
      index: highlightedIndex < 0 ? 0 : (highlightedIndex + step + optionCount) % optionCount,
    };
  }
  if (key === "Enter") {
    // Enter with nothing highlighted belongs to the composer — that is how a
    // free-text answer is sent. Only claim it once the cursor is on an option.
    return highlightedIndex >= 0 && highlightedIndex < optionCount
      ? { type: "select", index: highlightedIndex }
      : undefined;
  }
  const digit = Number.parseInt(key, 10);
  if (Number.isNaN(digit) || digit < 1 || digit > 9 || digit > optionCount) {
    return undefined;
  }
  return { type: "select", index: digit - 1 };
}

interface PendingUserInputPanelBaseProps {
  pendingUserInputs: PendingUserInput[];
  respondingRequestIds: ReadonlyArray<ApprovalRequestId>;
  answers: Record<string, PendingUserInputDraftAnswer>;
  questionIndex: number;
  /** The asking Mate's face (`ComposerAskFace`); a plain agent's mark without one. */
  face?: ReactNode;
  /** Who asks, by name. */
  who?: string;
}

/** What answering the card does. A read-only card has none of it. */
interface PendingUserInputAnswerHandlers {
  onToggleOption: (questionId: string, optionValue: string) => void;
  onAdvance: () => void;
  onDismiss: (requestId: ApprovalRequestId) => void;
}

export const ComposerPendingUserInputPanel = memo(function ComposerPendingUserInputPanel({
  pendingUserInputs,
  respondingRequestIds,
  answers,
  questionIndex,
  face,
  who,
  onToggleOption,
  onAdvance,
  onDismiss,
}: PendingUserInputPanelBaseProps & PendingUserInputAnswerHandlers) {
  const answer = useMemo(
    () => ({ onToggleOption, onAdvance, onDismiss }),
    [onAdvance, onDismiss, onToggleOption],
  );
  const activePrompt = pendingUserInputs[0];
  if (!activePrompt) return null;

  return (
    <ComposerPendingUserInputCard
      key={activePrompt.requestId}
      prompt={activePrompt}
      isResponding={respondingRequestIds.includes(activePrompt.requestId)}
      answers={answers}
      questionIndex={questionIndex}
      waitingLabel={NEEDS_YOU_WORD}
      face={face}
      who={who}
      answer={answer}
    />
  );
});

/**
 * The same card for a viewer who may not answer it — a question on someone
 * else's agent (D6). It shows the question and its options and says whom it
 * waits on; nothing on it is a control but the disclosure toggle, and no key
 * answers it.
 */
export const ComposerPendingUserInputReadOnlyPanel = memo(
  function ComposerPendingUserInputReadOnlyPanel({
    pendingUserInputs,
    waitingLabel,
    face,
    who,
  }: {
    pendingUserInputs: PendingUserInput[];
    waitingLabel: string;
    face?: ReactNode;
    who?: string;
  }) {
    const activePrompt = pendingUserInputs[0];
    if (!activePrompt) return null;

    // A reader drafts no answers, so the card shows the first question as asked.
    return (
      <ComposerPendingUserInputCard
        key={activePrompt.requestId}
        prompt={activePrompt}
        isResponding={false}
        answers={NO_DRAFT_ANSWERS}
        questionIndex={0}
        waitingLabel={waitingLabel}
        face={face}
        who={who}
        answer={null}
      />
    );
  },
);

const NO_DRAFT_ANSWERS: Record<string, PendingUserInputDraftAnswer> = {};

const ComposerPendingUserInputCard = memo(function ComposerPendingUserInputCard({
  prompt,
  isResponding,
  answers,
  questionIndex,
  waitingLabel,
  face,
  who = "The agent",
  answer,
}: {
  prompt: PendingUserInput;
  isResponding: boolean;
  answers: Record<string, PendingUserInputDraftAnswer>;
  questionIndex: number;
  waitingLabel: string;
  face?: ReactNode | undefined;
  who?: string | undefined;
  answer: PendingUserInputAnswerHandlers | null;
}) {
  const progress = derivePendingUserInputProgress(prompt.questions, answers, questionIndex);
  const activeQuestion = progress.activeQuestion;
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const onAdvanceRef = useRef(answer?.onAdvance);
  const optionsRef = useRef<HTMLDivElement>(null);
  const [optimisticSingleSelect, setOptimisticSingleSelect] = useState<{
    questionId: string;
    optionValue: string;
  } | null>(null);
  // Collapsing hides everything but the header so a tall prompt stops covering
  // the thread the user is trying to read. Scoped to a single question: the card
  // is keyed by request id so the next prompt starts expanded, and storing the
  // collapsed question's id (rather than a bare flag) reopens the card when the
  // prompt advances to its next question, which can happen without a click —
  // sending from the composer advances the active question.
  const [collapsedQuestionId, setCollapsedQuestionId] = useState<string | null>(null);
  const isCollapsed = collapsedQuestionId !== null && collapsedQuestionId === activeQuestion?.id;
  // Arrow-key cursor. The digit shortcuts below cover the first nine options
  // and need no cursor; this is for reaching the rest, and for anyone who
  // reads down a list rather than counting it. -1 means "nothing highlighted",
  // which is the state every question starts in — highlighting the first
  // option by default would suggest a pre-made choice.
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  useEffect(() => {
    onAdvanceRef.current = answer?.onAdvance;
  }, [answer]);

  // A pick clears what was typed, so words here when its delay ends were typed after it: they
  // replace the pick and are still being written, and the question stays.
  const customAnswerRef = useRef(progress.customAnswer);
  useEffect(() => {
    customAnswerRef.current = progress.customAnswer;
  }, [progress.customAnswer]);

  useEffect(() => {
    if (!activeQuestion || activeQuestion.multiSelect || !optimisticSingleSelect) {
      return;
    }
    if (optimisticSingleSelect.questionId !== activeQuestion.id) {
      setOptimisticSingleSelect(null);
      return;
    }
    if (
      progress.customAnswer.trim().length === 0 &&
      progress.selectedOptionValues.includes(optimisticSingleSelect.optionValue)
    ) {
      setOptimisticSingleSelect(null);
    }
  }, [
    activeQuestion,
    optimisticSingleSelect,
    progress.customAnswer,
    progress.selectedOptionValues,
  ]);

  // A new question starts with nothing highlighted, so a cursor left on
  // option 3 cannot silently point at a different question's option 3.
  useEffect(() => {
    setHighlightedIndex(-1);
  }, [activeQuestion?.id]);

  // A delayed answer only advances its own question, while it can still be answered: moving to
  // another question, a response in flight or losing the answer handlers cancels it.
  const canAnswer = answer !== null && !isResponding;
  useEffect(() => {
    const clearAutoAdvance = () => {
      if (autoAdvanceTimerRef.current !== null) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
    };
    if (!canAnswer || activeQuestion?.id === undefined) clearAutoAdvance();
    return clearAutoAdvance;
  }, [activeQuestion?.id, canAnswer]);

  const handleOptionSelection = useCallback(
    (questionId: string, optionValue: string) => {
      if (answer === null) return;
      if (activeQuestion?.multiSelect) {
        answer.onToggleOption(questionId, optionValue);
        return;
      }
      setOptimisticSingleSelect({ questionId, optionValue });
      answer.onToggleOption(questionId, optionValue);
      if (autoAdvanceTimerRef.current !== null) {
        window.clearTimeout(autoAdvanceTimerRef.current);
      }
      autoAdvanceTimerRef.current = window.setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        if (customAnswerRef.current.length > 0) return;
        const before = optionsRef.current;
        const hadFocus = before?.contains(before.ownerDocument.activeElement) ?? false;
        flushSync(() => onAdvanceRef.current?.());
        // The next question's options replace the focused one (in a box of their own), so focus
        // would fall to <body>.
        const options = optionsRef.current;
        if (!hadFocus || !options || options.contains(options.ownerDocument.activeElement)) return;
        const next =
          options.querySelector<HTMLElement>('[aria-pressed="true"]') ??
          options.querySelector<HTMLElement>("button");
        const scroller = options.closest<HTMLElement>("[data-pending-question-scroller]");
        // An answer below the text of a long question takes no press before it is seen: the keys
        // scroll the question first.
        const seen =
          next === null ||
          scroller === null ||
          next.getBoundingClientRect().bottom <= scroller.getBoundingClientRect().bottom + 1;
        (seen ? next : scroller)?.focus({ preventScroll: true });
      }, 200);
    },
    [activeQuestion, answer],
  );

  // Keyboard shortcut: number keys 1-9 select corresponding options when focus is
  // outside editable fields. Multi-select prompts toggle options in place; single-
  // select prompts keep the existing auto-advance behavior. Collapsed prompts opt
  // out, since the numbers they refer to are not on screen; a read-only card
  // claims no key at all.
  useEffect(() => {
    if (answer === null || !activeQuestion || isResponding || isCollapsed) return;
    const handler = (event: globalThis.KeyboardEvent) => {
      // A key another control already handled, or one typed into a dialog, menu or select,
      // belongs to that control.
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      // A field's keys are its own, the Files editor's too (inside its shadow root).
      const target = event.target;
      if (isEditableFocused(target)) return;
      if (
        target instanceof HTMLElement &&
        target.closest(
          '[role="dialog"], [aria-modal="true"], [role="menu"], [role="combobox"], [data-slot$="popup"]',
        )
      ) {
        return;
      }
      const action = pendingUserInputKeyAction(
        event.key,
        activeQuestion.options.length,
        highlightedIndex,
      );
      if (action === undefined) return;
      event.preventDefault();
      if (action.type === "move") {
        setHighlightedIndex(action.index);
        // The cursor is only a look: the options scroll so the one Enter would answer is seen.
        optionsRef.current?.children[action.index]?.scrollIntoView({ block: "nearest" });
        return;
      }
      const option = activeQuestion.options[action.index];
      if (!option) return;
      // A held digit answers once: its repeats would toggle the option back and forth.
      if (event.repeat) return;
      handleOptionSelection(activeQuestion.id, option.value ?? option.label);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [answer, activeQuestion, handleOptionSelection, highlightedIndex, isCollapsed, isResponding]);

  if (!activeQuestion) {
    return null;
  }

  const customAnswerActive = progress.customAnswer.trim().length > 0;

  return (
    <Collapsible
      open={!isCollapsed}
      onOpenChange={(open) => {
        setCollapsedQuestionId(open ? null : activeQuestion.id);
      }}
    >
      <AskDock
        actions={
          answer === null ? (
            <Text variant="remark" data-pending-user-input-waiting>
              {waitingLabel}
            </Text>
          ) : prompt.dismissible ? (
            // Not now closes an async question without sending a reply.
            <Button
              data-pending-user-input-dismiss
              disabled={isResponding}
              onClick={() => answer.onDismiss(prompt.requestId)}
              size="sm"
              variant="ghost"
            >
              {NOT_NOW}
            </Button>
          ) : undefined
        }
        detail={
          // Folded, the question's first line stands for it; open, it leads the options below.
          isCollapsed ? (
            <span className="block truncate font-medium text-foreground">
              {activeQuestion.question}
            </span>
          ) : undefined
        }
        face={face ?? <ComposerAskMark />}
        kind="question"
        label={`${who} asks: ${activeQuestion.header}`}
        title={
          // The head folds the options away, so a tall question stops covering the conversation.
          <CollapsibleTrigger
            title={
              isCollapsed
                ? "Show the question and its options"
                : "Hide the question and its options"
            }
            data-pending-user-input-toggle={isCollapsed ? "collapsed" : "expanded"}
            className="group inline-flex max-w-full items-center gap-1.5 rounded-mark align-bottom outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <span className="min-w-0 truncate">
              <span data-pending-request-kind="question">{questionHead(who, answer !== null)}</span>
              {prompt.questions.length > 1 ? (
                <span
                  className="font-normal text-muted-foreground tabular-nums"
                  data-pending-request-progress={`${questionIndex + 1}/${prompt.questions.length}`}
                >
                  {` · ${questionIndex + 1} of ${prompt.questions.length}`}
                </span>
              ) : null}
              {/* Whom it waits on: the face's needs pose says it is the viewer; someone else is
                  named where the dismiss would stand. */}
              {answer === null ? null : (
                <span className="sr-only" data-pending-user-input-waiting>
                  {waitingLabel}
                </span>
              )}
            </span>
            {/* The chevron points at the options: down while they are open below, up folded. */}
            <ChevronDownIcon
              aria-hidden="true"
              className={cn(
                "size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:text-foreground",
                isCollapsed && "rotate-180",
              )}
            />
          </CollapsibleTrigger>
        }
      >
        {/* The options' text lines up with the question's: each option's own inset is paid
            back to the left, and the panel's pixel keeps their focus rings from being shaved
            while its height animates. */}
        <CollapsiblePanel className={cn("-ms-[11px]", answer !== null && "pointer-coarse:ms-0")}>
          {/* The question, whole and with the lines it was written in, and its options are one
              scroller, so no text is cut in a box of its own. It keeps within the height a card
              over the conversation takes and, over a phone's keyboard, within the screen left, so
              every option can be reached. Each question opens at its top. */}
          <div
            key={activeQuestion.id}
            aria-label="The question and its options"
            className={cn(
              "max-h-[max(7rem,min(var(--run-card-cap),calc(var(--app-height)-16rem)))] p-px",
              SCROLLING_TEXT_CLASS,
            )}
            data-pending-question-scroller
            role="group"
            tabIndex={0}
          >
            <p
              className={cn(
                "ps-2.5 pe-2 pb-2 whitespace-pre-line wrap-break-word font-medium text-foreground text-line leading-4.5",
                answer !== null && "pointer-coarse:ps-0",
              )}
            >
              {activeQuestion.question}
            </p>
            {activeQuestion.multiSelect ? (
              <p className="ps-2.5 pb-1 text-secondary-label text-caption">
                Select one or more options.
              </p>
            ) : null}
            <div
              className={cn("space-y-0.5", answer !== null && "pointer-coarse:space-y-2")}
              ref={optionsRef}
            >
              {activeQuestion.options.map((option, index) => {
                const optionValue = option.value ?? option.label;
                // The Mate's recommendation is its pick, said beside the words it marks.
                const shown = recommendedOption(option.label);
                const title = shown.recommended ? (
                  <>
                    {shown.words}
                    <span className="ms-2 font-normal text-muted-foreground">{`${who}'s pick`}</span>
                  </>
                ) : (
                  shown.words
                );
                const isOptimisticallySelected =
                  optimisticSingleSelect?.questionId === activeQuestion.id &&
                  optimisticSingleSelect.optionValue === optionValue;
                const isSelected =
                  isOptimisticallySelected ||
                  (!customAnswerActive && progress.selectedOptionValues.includes(optionValue));
                const isHighlighted = index === highlightedIndex;
                const description =
                  option.description && option.description !== option.label
                    ? option.description
                    : undefined;
                if (answer === null) {
                  return (
                    <Row
                      key={`${activeQuestion.id}:${optionValue}`}
                      size="sm"
                      title={title}
                      line={description}
                      lineWraps
                      meta={
                        isSelected ? <CheckIcon className="size-3.5 text-primary" /> : undefined
                      }
                    />
                  );
                }
                const shortcutKey = index < 9 ? index + 1 : null;
                return (
                  <div
                    key={`${activeQuestion.id}:${optionValue}`}
                    className={cn(isResponding && "opacity-50")}
                  >
                    <Row
                      size="sm"
                      pressable
                      // No pointer lights an answer under a finger: its edge says it is pressed.
                      className="pointer-coarse:border pointer-coarse:border-border"
                      aria-disabled={isResponding || undefined}
                      data-highlighted={isHighlighted ? "" : undefined}
                      render={
                        <button
                          type="button"
                          aria-current={isHighlighted ? "true" : undefined}
                          aria-pressed={isSelected}
                          disabled={isResponding}
                          onClick={() => {
                            handleOptionSelection(activeQuestion.id, optionValue);
                          }}
                        />
                      }
                      title={title}
                      line={description}
                      lineWraps
                      meta={
                        isSelected ? (
                          <CheckIcon className="size-3.5 text-primary" />
                        ) : shortcutKey !== null ? (
                          <Kbd className="pointer-coarse:hidden">{shortcutKey}</Kbd>
                        ) : undefined
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </CollapsiblePanel>
      </AskDock>
    </Collapsible>
  );
});
