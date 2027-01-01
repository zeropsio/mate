import {
  projectPress,
  hqKeptGitQuestions,
  hqOperationOf,
  operationFailureWords,
  type KeptGitQuestionView,
  type ProjectPress,
} from "@t3tools/client-runtime/data";
import {
  codeStanding,
  codeStandingOffers,
  type CodeStanding,
  type CodeStandingOffers,
} from "@t3tools/client-runtime/zerops";
import { orgProjectMates, type ProjectMate } from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import { useCallback } from "react";
import { useAccountOrgId, useProjection } from "./accountData";
import { useAddMateDoor } from "./addMateDoor";
import { useHqStructure } from "./useHqOffers";

const NO_QUESTIONS = Atom.make<ReadonlyArray<KeptGitQuestionView>>([]);
const APP_MATES_UNREAD = Atom.make<
  Readonly<Record<string, ReadonlyArray<ProjectMate>>> | undefined
>(undefined);

export interface CodeStandingView {
  readonly standing: CodeStanding;
  readonly offers: CodeStandingOffers;
  readonly addMateWhy?: string | undefined;
  /** The one answer about the project's deletion, whose code goes with it. */
  readonly deletion: ProjectPress;
  readonly stopped?: string | undefined;
}

/** One wiring of HQ's facts and existing doors to the code-standing decision. */
export function useCodeStandings(): (appId: string) => CodeStandingView {
  const structure = useHqStructure();
  const orgId = useAccountOrgId();
  const questions = useProjection(hqKeptGitQuestions, orgId, NO_QUESTIONS);
  const appMates = useProjection(orgProjectMates, orgId, APP_MATES_UNREAD);
  const addMateDoor = useAddMateDoor();
  return useCallback(
    (appId) => {
      const app = structure?.apps.find(({ id }) => id === appId);
      const deletion = hqOperationOf(app?.operation, "app_deletion");
      const births = app?.births?.length ?? 0;
      const mates = appMates?.[appId];
      const standing =
        app === undefined || mates === undefined
          ? { kind: "unread" as const }
          : codeStanding({
              placed:
                app.projects.length +
                births +
                (app.environments?.length ?? 0) +
                (app.hiddenEnvironments?.length ?? 0),
              mates: mates.length,
              contents: app.contents,
              asked: questions.some(({ question }) => question.appId === appId),
              deletion: deletion.kind,
            });
      const door = addMateDoor(appId);
      const answer = projectPress(app, "app_deletion");
      const offers = codeStandingOffers(standing, {
        deleteApp:
          answer.kind === "offered" ? "allowed" : answer.kind === "held" ? "held" : "refused",
        addMate: door.kind === "unknown" ? "none" : door.kind,
      });
      return {
        standing,
        offers,
        deletion: answer,
        ...(door.kind === "off" ? { addMateWhy: door.why } : {}),
        ...(deletion.kind === "failed"
          ? { stopped: operationFailureWords(deletion.failure, "app_deletion") }
          : {}),
      };
    },
    [structure, questions, appMates, addMateDoor],
  );
}
