/**
 * What a call printed or returned, in its well under its row once opened (`stepPrints.ts`): whole
 * where it is short, else its start and its end with a press onto the rest. A person who may not
 * open the Mate's files keeps its one line, and how much more there is.
 */
import { InlineButton } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import { cn } from "~/lib/utils";
import { moreLines, skippedWords } from "./callOutput.logic";
import type { StepOutput } from "./opens.logic";
import { Well, WellFold, WellLine } from "./RunDisclosure";
import { type StepPrints, useCallPrint } from "./stepPrints";
import { useRowChars } from "./useRowChars";

const PRINT = "block min-w-0 font-mono whitespace-pre-wrap break-words text-foreground/80";

/** One output of a step, in its well. */
export function CallOutput({
  output,
  from,
}: {
  readonly output: StepOutput;
  readonly from: StepPrints;
}) {
  const [rowChars, measure] = useRowChars();
  const { text, end, folded, copied, missing } = useCallPrint(output, from, rowChars);
  const part = `detail-end:${output.key}`;
  const whole = (
    <>
      <code className={PRINT}>{text}</code>
      {end === undefined ? null : (
        <>
          <WellLine>{skippedWords(end.skippedLines)}</WellLine>
          <code className={PRINT}>{end.text}</code>
        </>
      )}
    </>
  );
  return (
    <Well
      copies="what it returned"
      follows={from.running}
      label={output.label}
      part={part}
      value={copied}
    >
      <code aria-hidden="true" className={cn(PRINT, "h-0 overflow-hidden")} ref={measure}>
        <span className="block w-[100ch]" />
      </code>
      {folded === null ? (
        whole
      ) : (
        <WellFold
          end={folded.end === "" ? null : <code className={PRINT}>{folded.end}</code>}
          part={`${part}:all`}
          press={folded.between}
          start={<code className={PRINT}>{folded.start}</code>}
        >
          {whole}
        </WellFold>
      )}
      {missing === null || (missing.lines === 0 && missing.state === "withheld") ? null : (
        <WellLine>
          <span className="flex items-center gap-2">
            {missing.lines === 0 ? "The rest of it" : moreLines(missing.lines)}
            {missing.state === "reading" ? <Spinner size="sm" /> : null}
            {missing.again === null ? null : (
              <InlineButton onClick={missing.again} tone="muted">
                Try again
              </InlineButton>
            )}
          </span>
        </WellLine>
      )}
    </Well>
  );
}
