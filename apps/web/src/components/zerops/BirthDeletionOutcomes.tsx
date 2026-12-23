import { listWords } from "@t3tools/shared/listWords";
import { RegistryContext } from "@effect/atom-react";
import {
  birthDeletionAcknowledgementId,
  birthDeletionOutcomes,
  operationFailureWords,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useContext, useEffect } from "react";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useAccountDataOptional, useProjection } from "~/zerops/ZeropsAccountData";
import { noticeDoor } from "~/lib/notices";

const EMPTY = Atom.make([] as ReturnType<typeof birthDeletionOutcomes.derive>);

/** HQ keeps each result until its maker has seen its warning and acknowledged it. */
export function BirthDeletionOutcomes() {
  const data = useAccountDataOptional();
  const orgId = data?.orgId ?? null;
  const outcomes = useProjection(birthDeletionOutcomes, orgId, EMPTY);
  const operations = useAccountOperations();
  const registry = useContext(RegistryContext);
  useEffect(() => {
    if (data === null || orgId === null) return;
    for (const outcome of outcomes) {
      // Another render may have submitted the acknowledgement since this render read its list.
      if (
        !registry
          .get(data.data.project(birthDeletionOutcomes, orgId))
          .some((item) => item.id === outcome.id)
      )
        continue;
      const requestId = birthDeletionAcknowledgementId(orgId, outcome.id);
      const failure = outcome.operation.failure;
      const settlement =
        failure !== undefined &&
        outcome.outcome !== "done" &&
        outcome.outcome !== "unconfirmed_setup"
          ? { kind: "failed" as const, reason: operationFailureWords(failure, "birth_deletion") }
          : { kind: "succeeded" as const };
      if (outcome.outcome === "unconfirmed_setup") {
        const resources = outcome.unconfirmedSetup ?? [];
        const names = [
          ...(resources.includes("mate_key") ? ["Mate key"] : []),
          ...(resources.includes("zcp_service") ? ["zcp service"] : []),
        ];
        noticeDoor.add({
          id: requestId,
          type: "warning",
          title: "Check the setup in Platform",
          description: `Couldn't confirm the deletion of ${names.length > 0 ? `the ${listWords(names)}` : "everything the setup made"}${outcome.projectId === undefined ? "" : ` in project ${outcome.projectId}`}.`,
          timeout: 0,
        });
      } else if (outcome.operation.failure !== undefined) {
        noticeDoor.add({
          id: requestId,
          type: "error",
          title: "Mate setup could not be deleted",
          description: operationFailureWords(outcome.operation.failure, "birth_deletion"),
          timeout: 0,
        });
      }
      void operations
        .submit(
          { kind: "acknowledge-birth-deletion", orgId, id: outcome.id, settlement },
          requestId,
        )
        .then(({ progress }) => {
          if (progress.stage === "done" && progress.outcome === "succeeded") return;
          noticeDoor.add({
            type: "error",
            title: "Couldn't note that you saw this deletion",
            description: "The result may be shown again when you return.",
          });
        })
        .catch(() => {
          noticeDoor.add({
            type: "error",
            title: "Couldn't note that you saw this deletion",
            description: "The result may be shown again when you return.",
          });
        });
    }
  }, [data, operations, orgId, outcomes, registry]);
  return null;
}
