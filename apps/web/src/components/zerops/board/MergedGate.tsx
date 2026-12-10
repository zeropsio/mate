import type {
  GateStepView,
  MergedGatePress,
  MergedGateView,
} from "@t3tools/client-runtime/zerops/work/mergedGate";

import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Text } from "../../ui/text";
import { cn } from "~/lib/utils";

/** What the gate's presses do on this page; a press with no act here is not drawn. */
export type MergedGateActs = Readonly<
  Partial<Record<MergedGatePress, (from: HTMLElement) => void>>
>;

/** Where the reader's ask to release stands: not pressed, on its way, or refused in HQ's words. */
export type MergedGateAsk =
  | { readonly s: "idle" }
  | { readonly s: "asking" }
  | { readonly s: "refused"; readonly words: string };

const IDLE: MergedGateAsk = { s: "idle" };

const TONE = { neutral: "default", info: "busy", ok: "ok", danger: "failed" } as const;

const STEP_MARKS = { done: " ✓", now: " …", next: "", failed: " ✗" } as const;

/** A release's steps on one line, as HQ names them: "Build ✓ · Deploy … · Check · Live". */
function StepLine({ steps }: { readonly steps: ReadonlyArray<GateStepView> }) {
  return (
    <Text className="flex flex-wrap items-center gap-x-1.5" render={<p />} variant="remark">
      {steps.map((step, index) => (
        <span className="flex items-center gap-x-1.5" key={step.word}>
          {index === 0 ? null : <span aria-hidden="true">·</span>}
          <span
            className={cn(
              step.state === "now" && "font-medium text-foreground",
              step.state === "failed" && "text-status-failed-text",
              step.state === "done" && "text-foreground",
            )}
          >
            {step.word}
            {STEP_MARKS[step.state]}
          </span>
        </span>
      ))}
    </Text>
  );
}

/**
 * The Merged gate, before Merged's rows: whether the reader can go to Production now, with what,
 * and where (`mergedGateView`); its release press opens the release's review, its quiet Ask asks
 * the releasers (`ask`: where that ask stands). A wash card with an even hairline, never a
 * coloured edge.
 */
export function MergedGate({
  view,
  acts,
  ask = IDLE,
  steps,
}: {
  readonly view: MergedGateView;
  readonly acts: MergedGateActs;
  readonly ask?: MergedGateAsk | undefined;
  /** The release on its way: its steps as HQ names them, drawn while the gate says it releases. */
  readonly steps?: ReadonlyArray<GateStepView> | undefined;
}) {
  const asks = view.presses.some(({ press }) => press === "ask");
  const presses = view.presses.flatMap((each) => {
    const act = acts[each.press];
    return act === undefined ? [] : [{ ...each, act }];
  });
  return (
    <Card data-zerops-release-gate={view.tone} size="sm" tone={TONE[view.tone]} variant="wash">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="grid min-w-48 flex-1 gap-0.5 max-sm:basis-full">
          <Text render={<p />} variant="description">
            <span
              className={cn(
                "font-medium",
                view.tone === "danger" ? "text-status-failed-text" : "text-foreground",
              )}
            >
              {view.head}
            </span>
          </Text>
          {view.detail === null ? null : (
            <Text render={<p />} variant="remark">
              {view.detail}
            </Text>
          )}
          {view.tone !== "info" || steps === undefined || steps.length === 0 ? null : (
            <StepLine steps={steps} />
          )}
        </div>
        {presses.length === 0 ? null : (
          <span className="flex flex-wrap items-center gap-2">
            {presses.map((each) => (
              <Button
                disabled={each.press === "ask" && ask.s === "asking"}
                key={each.press}
                onClick={(event) => {
                  each.act(event.currentTarget);
                }}
                size="sm"
                variant={each.primary ? "primary" : each.press === "ask" ? "ghost" : "secondary"}
              >
                {each.press === "ask" && ask.s === "asking" ? "Asking…" : each.label}
              </Button>
            ))}
          </span>
        )}
      </div>
      {asks && ask.s === "refused" ? (
        <Text className="mt-2" render={<p />} role="alert" variant="error">
          {ask.words}
        </Text>
      ) : null}
    </Card>
  );
}
