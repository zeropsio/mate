/**
 * The open design's name and where it stands, quiet in the canvas's corner bar; pressed, what that
 * means and the one press that takes the design further. It saves by itself, so nothing here saves.
 */
import type { DesignStanding, DesignStep } from "@t3tools/client-runtime/zerops/designStanding";
import { ChevronDownIcon, CloudCheckIcon, CloudOffIcon, HistoryIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";

export function DesignSign(props: {
  readonly name: string;
  readonly standing: DesignStanding;
  /** What was drawn in it before, asked for while the sign is open. */
  readonly history?: ((close: () => void) => ReactNode) | undefined;
  readonly onOpen?: (open: boolean) => void;
  /** Answers why it could not, or null once it is done. */
  readonly onStep: (step: DesignStep) => Promise<string | null>;
  /**
   * An earlier state is looked at: the sign is that state's line in the canvas's corner ("As it
   * was 26 minutes ago"), and opens the history alone, to look at another.
   */
  readonly past?: { readonly words: string; readonly busy: boolean } | undefined;
}) {
  const { standing } = props;
  const [open, setOpen] = useState(false);
  const [going, setGoing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const change = (next: boolean) => {
    setOpen(next);
    props.onOpen?.(next);
    if (!next) setFailure(null);
  };
  const step = () => {
    if (standing.step === null) return;
    setGoing(true);
    setFailure(null);
    void props.onStep(standing.step.does).then((why) => {
      setGoing(false);
      setFailure(why);
    });
  };
  const { past } = props;
  if (past !== undefined) {
    return (
      <Popover onOpenChange={change} open={open}>
        <PopoverTrigger
          render={
            <Button aria-label={`${past.words}. The design's history`} size="xs" variant="ghost" />
          }
        >
          {past.busy ? <Spinner size="xs" /> : <HistoryIcon aria-hidden="true" />}
          <span className="@max-md:hidden">{past.words}</span>
          <ChevronDownIcon aria-hidden="true" />
        </PopoverTrigger>
        <PopoverPopup align="start" side="bottom" sideOffset={8} width="lg">
          {props.history?.(() => change(false))}
        </PopoverPopup>
      </Popover>
    );
  }
  return (
    <Popover onOpenChange={change} open={open}>
      <PopoverTrigger
        render={
          <Button aria-label={`${props.name}: ${standing.word}`} size="sm" variant="ghost-muted" />
        }
      >
        {going || standing.moving ? (
          <Spinner size="xs" />
        ) : standing.held ? (
          <CloudOffIcon aria-hidden="true" />
        ) : (
          <CloudCheckIcon aria-hidden="true" />
        )}
        <span className="hidden @xl:block">{standing.word}</span>
      </PopoverTrigger>
      <PopoverPopup align="start" side="bottom" sideOffset={8} width="lg">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <Text render={<h3 />} variant="heading">
              {standing.word}
            </Text>
            {standing.line === null ? null : (
              <Text render={<p />} variant="description">
                {standing.line}
              </Text>
            )}
          </div>
          {standing.step === null ? null : (
            <div className="flex flex-col gap-1.5">
              <Button
                aria-busy={going}
                disabled={going || standing.step.waits !== undefined}
                onClick={step}
                size="sm"
                variant="secondary"
              >
                {going ? <Spinner size="xs" /> : null}
                {standing.step.label}
              </Button>
              {standing.step.waits === undefined ? null : (
                <Text render={<p />} variant="meta">
                  {standing.step.waits}
                </Text>
              )}
            </div>
          )}
          {failure === null ? null : <Failure cause={failure} />}
          {props.history?.(() => change(false))}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
