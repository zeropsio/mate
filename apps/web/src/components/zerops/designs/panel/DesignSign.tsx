/**
 * The open design's name and where it stands, quiet in the canvas's corner bar; pressed, what that
 * means and the one press that takes the design further. It saves by itself, so nothing here saves.
 */
import type { DesignStanding, DesignStep } from "@t3tools/client-runtime/zerops/designStanding";
import { CloudCheckIcon, CloudIcon, CloudOffIcon } from "lucide-react";
import { useContext, useState } from "react";

import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";

import { BarGiveWay, SIGN_FOLDED } from "../canvas/barGiveWay";

export function DesignSign(props: {
  readonly name: string;
  readonly standing: DesignStanding;
  /**
   * A word it may say next whose room it keeps (the saving's, or the one it said before it), so
   * that its words coming and going move nothing beside it.
   */
  readonly room?: string | undefined;
  readonly onOpen?: (open: boolean) => void;
  /** Answers why it could not, or null once it is done. */
  readonly onStep: (step: DesignStep) => Promise<string | null>;
}) {
  const { standing } = props;
  const [open, setOpen] = useState(false);
  const [going, setGoing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Where the corner bars are short of room its words go first, its mark stays (`barGiveWay`).
  const folded = useContext(BarGiveWay) >= SIGN_FOLDED;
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
  return (
    <Popover onOpenChange={change} open={open}>
      <PopoverTrigger
        render={
          <Button aria-label={`${props.name}: ${standing.word}`} size="sm" variant="ghost-muted" />
        }
      >
        {going || standing.moving ? (
          <Spinner />
        ) : standing.held ? (
          <CloudOffIcon aria-hidden="true" />
        ) : standing.same ? (
          <CloudCheckIcon aria-hidden="true" />
        ) : (
          <CloudIcon aria-hidden="true" />
        )}
        {folded ? null : props.room === undefined || props.room === standing.word ? (
          <span>{standing.word}</span>
        ) : (
          <span className="grid justify-items-start">
            <span className="[grid-area:1/1]">{standing.word}</span>
            <span aria-hidden className="invisible [grid-area:1/1]">
              {props.room}
            </span>
          </span>
        )}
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
        </div>
      </PopoverPopup>
    </Popover>
  );
}
