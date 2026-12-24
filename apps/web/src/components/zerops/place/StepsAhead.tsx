/**
 * The steps still ahead of a first release where nothing is merged yet, numbered from now: the
 * reader's own in the attention tint, one under way as its spinner, the rest still to come.
 */
import { StepNumber } from "../../ui/step-number";
import { Text } from "../../ui/text";
import type { StepAhead } from "~/zerops/firstMerge.logic";
import { cn } from "~/lib/utils";

const MARK = { yours: "attention", busy: "busy", ahead: "todo" } as const;

export function StepsAhead({ steps }: { readonly steps: ReadonlyArray<StepAhead> }) {
  return (
    <ol className="m-0 grid list-none gap-4 p-0">
      {steps.map(({ title, said, state }, index) => (
        <li
          aria-current={index === 0 ? "step" : undefined}
          className="flex min-w-0 items-start gap-3"
          key={title}
        >
          <StepNumber icon={index + 1} n={index + 1} state={MARK[state]} />
          <span
            className={cn(
              "min-w-0 flex-1 text-body leading-6 font-medium text-pretty",
              state === "ahead" && "text-muted-foreground",
            )}
          >
            {title}
          </span>
          {said === undefined ? null : (
            <Text className="shrink-0 leading-6" render={<span />} variant="note">
              {said}
            </Text>
          )}
        </li>
      ))}
    </ol>
  );
}
