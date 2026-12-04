import { workOperationText } from "@t3tools/client-runtime/zerops/work/workStep";
import { workStepWords } from "@t3tools/client-runtime/zerops";

import { Dot } from "~/components/ui/dot";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";

import { workElapsed } from "./workTime";

interface ActivityEvidence {
  readonly kind: string;
  readonly since?: string | undefined;
  readonly step?: number | undefined;
  readonly of?: number | undefined;
  readonly tag?: string | undefined;
  readonly reason?: string | undefined;
  readonly batch?: boolean | undefined;
}

type ActivityRead = {
  readonly busy: ReadonlyArray<string | ActivityEvidence>;
  readonly failed: ReadonlyArray<string | ActivityEvidence>;
};

export interface WorkActivity {
  readonly tone: "busy" | "failed";
  readonly words: string;
  readonly failure?: string | undefined;
  readonly elapsed?: string | undefined;
  readonly reason?: string | undefined;
}

/** All Work surfaces say the same activity, from the facts supplied by HQ or a local batch. */
export function workActivity(
  { busy, failed }: ActivityRead,
  nowMs?: number,
): WorkActivity | undefined {
  const failure = failed[0];
  const code = failure ?? busy[0];
  if (code === undefined) return undefined;
  const fact = typeof code === "string" ? { kind: code } : code;
  const progress =
    fact.step === undefined || fact.of === undefined
      ? undefined
      : workStepWords(fact.step, fact.of, fact.batch);
  const word = workOperationText(fact.kind, {
    failed: failure !== undefined,
    tag: fact.tag,
    progress,
  })?.word;
  if (word === undefined) return undefined;
  if (failure !== undefined)
    return { tone: "failed", words: word, failure: fact.kind, reason: fact.reason };
  const elapsed = fact.since === undefined ? undefined : workElapsed(fact.since, nowMs);
  return {
    tone: "busy",
    words: [word, elapsed].filter(Boolean).join(" · "),
    ...(elapsed === undefined ? {} : { elapsed }),
  };
}

export function ActivityMark({ tone }: Pick<WorkActivity, "tone">) {
  return tone === "failed" ? (
    <Dot tone="danger" />
  ) : (
    <Spinner aria-hidden="true" size="xs" tone="busy" />
  );
}

export function ActivityLine({
  activity,
  mark = true,
  wrap = false,
}: {
  readonly activity: WorkActivity;
  readonly mark?: boolean;
  readonly wrap?: boolean;
}) {
  const { tone, words, reason } = activity;
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 align-top">
      {mark ? <ActivityMark tone={tone} /> : null}
      <Text title={reason ?? words} truncate={!wrap} variant={tone === "failed" ? "error" : "meta"}>
        {words}
        {reason === undefined ? null : ` · ${reason}`}
      </Text>
    </span>
  );
}
