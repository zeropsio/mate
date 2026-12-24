/**
 * The place a crew's task goes, while it has none: a row like its people's, where the task's own
 * line stands once it works. Its press, *Give it a task*, opens the Board's untaken tasks as plain
 * titles; picking one gives it. Under them *New task…* writes one in the Board's own dialog, given to
 * the crew once it is on the Board. The Crew tab's card and the crews' card under the top bar draw it.
 */
import { CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import { WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { PlusIcon } from "lucide-react";
import { type ReactElement, type ReactNode, useState } from "react";

import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Row } from "../../ui/row";
import { Spinner } from "../../ui/spinner";
import type { CrewGiving } from "~/zerops/crew/useCrewGiving";
import { StopGlyph } from "../../ui/stops";
import { Text } from "../../ui/text";

/** What stands in the marks' column: the add's plus, or the task on its way. */
function SlotMark({ giving, off }: { readonly giving: boolean; readonly off: boolean }) {
  return giving ? (
    <Spinner aria-hidden="true" role="presentation" size="sm" tone="busy" />
  ) : (
    <PlusIcon
      aria-hidden="true"
      className={off ? "size-4 text-muted-foreground" : "size-4 text-primary"}
    />
  );
}

export function TaskSlot({
  give,
  off,
  busy,
  crew,
}: {
  readonly give: CrewGiving;
  /** Nobody leads the crew, so nobody could plan a task. */
  readonly off: boolean;
  /** A press at the crew is on its way: this one waits. */
  readonly busy: boolean;
  /**
   * The crew's name, where the card has no heading of its own (the crews' card under the top bar):
   * the slot is then drawn as that card draws a crew's task, the crew named under it.
   */
  readonly crew?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const giving = give.giving !== null;
  const title = give.giving?.title ?? CREW_WORDS.give;
  const mark = <SlotMark giving={giving} off={off} />;
  // Nobody leads to plan a task: the slot says what it takes, and presses nothing.
  const why = off ? CREW_WORDS.giveOff : undefined;
  const row = (trigger: ReactElement | undefined) =>
    crew === undefined ? (
      <Row
        aria-busy={giving}
        data-crew-slot=""
        lead={mark}
        line={why}
        pressable={trigger !== undefined}
        render={trigger}
        size="md"
        title={off ? <span className="text-muted-foreground">{title}</span> : title}
      />
    ) : (
      <Button
        aria-busy={giving}
        className="group/slot mx-2 flex min-w-0 text-start"
        data-crew-slot=""
        render={trigger ?? <div />}
        variant="bare"
      >
        <span
          className={cn(
            "grid min-w-0 flex-1 grid-cols-[2rem_minmax(0,1fr)] gap-x-3 rounded-control px-2 py-2 transition-colors duration-150 ease-out-strong",
            !off && "pointer-fine:group-hover/slot:bg-item-hover",
          )}
        >
          <span className="flex h-6 items-center justify-center">{mark}</span>
          <span className="grid min-w-0">
            <Text
              className={cn("line-clamp-3", off && "text-muted-foreground")}
              render={<span />}
              variant="headline"
            >
              {title}
            </Text>
            <Text render={<span />} truncate variant="meta">
              {why ?? crew}
            </Text>
          </span>
        </span>
      </Button>
    );
  if (off) return row(undefined);
  // The list stands under its row, as wide, its marks and words on the row's own.
  const line = crew === undefined ? "px-1.5" : "px-1";
  const item = (mark: ReactNode, words: string) => (
    <span
      className={cn(
        "grid min-h-9 w-full min-w-0 grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-3 rounded-control text-body transition-colors duration-150 ease-out group-hover/task:bg-item-hover",
        line,
      )}
    >
      <span className="flex justify-center">{mark}</span>
      <span className="min-w-0 truncate">{words}</span>
    </span>
  );
  return (
    <Popover onOpenChange={setOpen} open={open}>
      {row(<PopoverTrigger disabled={busy} />)}
      <PopoverPopup align="start" initialFocus={false} padding="none" width="anchor">
        <div className="flex flex-col gap-1 p-1" data-crew-give="">
          {give.held === null ? (
            <>
              {give.tasks.length === 0 ? (
                <Text className="px-2 pt-2 pb-1" variant="description">
                  {CREW_WORDS.giveNone}
                </Text>
              ) : (
                give.tasks.map((task) => (
                  <Button
                    className="group/task flex w-full text-start"
                    key={task.id}
                    onClick={() => {
                      setOpen(false);
                      give.onGive(task.id);
                    }}
                    variant="bare"
                  >
                    {item(<StopGlyph label={WORK_PHASE_WORDS[0]} stop={0} />, task.title)}
                  </Button>
                ))
              )}
              {/* A task not on the Board yet is written here, in the Board's own dialog. */}
              {give.onNewTask === null ? null : (
                <Button
                  className="group/task flex w-full text-start"
                  onClick={() => {
                    setOpen(false);
                    give.onNewTask?.();
                  }}
                  variant="bare"
                >
                  {item(
                    <PlusIcon aria-hidden="true" className="size-4 text-primary" />,
                    CREW_WORDS.newTask,
                  )}
                </Button>
              )}
            </>
          ) : (
            // A start the Mate would refuse: why, and the ask that clears it. No task can be given
            // until then, so none is offered.
            <div className="flex flex-col items-start gap-2 p-2">
              <Text render={<p />} variant="description">
                {give.held.words}
              </Text>
              <Button
                onClick={() => {
                  setOpen(false);
                  give.held?.onAsk();
                }}
                size="sm"
                variant="secondary"
              >
                {give.held.ask}
              </Button>
            </div>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
