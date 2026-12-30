import {
  SERVICE_ASK_WORDS as words,
  type MateServiceAsks,
} from "@t3tools/client-runtime/zerops/mateServiceAsks";
import { useAccountOrgId } from "~/zerops/accountData";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { actView } from "~/zerops/act";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { operationActWords, useOperationAct } from "~/zerops/useOperationPresses";
import { Button } from "../ui/button";
import { Failure } from "../ui/failure";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { ActButton, ActSaid } from "./AskPeople";

export function useServiceAnswers(projectId: string, services: MateServiceAsks) {
  const orgId = useAccountOrgId();
  const operations = useAccountOperationsOptional();
  const intent = (choice: MateServiceAsks["create"] | MateServiceAsks["notNow"]) =>
    orgId === null || !choice
      ? undefined
      : { kind: "answer-mate-services" as const, orgId, projectId, ...choice };
  const create = intent(services.create);
  const later = intent(services.notNow);
  const creating = useOperationAct(create);
  const declining = useOperationAct(later);
  const busy = creating?.stage === "working" || declining?.stage === "working";
  const now = useSecondsNowMs(busy);
  const yes = actView(operationActWords(services.label, words.starting), creating, now);
  const no = actView(operationActWords(words.notNow, words.answering), declining, now);
  const send = (answer: NonNullable<typeof create>) => {
    if (!busy && operations) void operations.press(answer).catch(() => undefined);
  };
  return {
    presses: !create ? null : (
      <span className="flex flex-wrap gap-1.5">
        <Button
          aria-busy={yes.busy || undefined}
          aria-label={`${yes.word}: ${services.title}`}
          disabled={busy}
          onClick={() => send(create)}
          size="sm"
          variant="secondary"
        >
          {yes.cue ? <Spinner size="xs" /> : null}
          {yes.word}
        </Button>
        {later ? (
          <ActButton
            aria-label={`${no.word}: ${services.title}`}
            disabled={busy}
            onClick={() => send(later)}
            size="sm"
            variant="outline"
            view={no}
          />
        ) : null}
      </span>
    ),
    reason: (
      <>
        <Text render={<p />} variant="remark">
          {services.remark}
        </Text>
        {services.failures.map((failure) => (
          <Failure key={failure} cause={failure} size="line" />
        ))}
        <ActSaid view={yes} />
        <ActSaid view={no} />
      </>
    ),
  };
}
