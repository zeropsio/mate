import {
  defaultAgentForRole,
  newMateTint,
  type CanonicalGroup,
} from "@t3tools/client-runtime/zerops";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import { newMateRecipeChange } from "@t3tools/client-runtime/zerops/newMateDoor";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { useMemo } from "react";

import { useAccountOrgId } from "~/zerops/accountData";
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";
import { useOpenReview } from "~/zerops/review";
import {
  useEnvironmentCreation,
  type EnvironmentCreationRun,
} from "~/zerops/useEnvironmentCreation";
import { useTakenBotNames, useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { useZeropsGroupRecipe } from "~/zerops/useZeropsGroupRecipe";

import { ProjectAccessDraft, roleProjectKind, WithDraftPeople } from "./projects/ProjectPeople";
import { useGitEnvironmentFormInputs } from "./useGitEnvironmentFormInputs";
import { ZeropsCreditForecast } from "./ZeropsCreditForecast";
import { ZeropsEnvironmentCreationDialog } from "./ZeropsEnvironmentCreationDialog";
import { creationRecipe, proposedEnvironmentName } from "./ZeropsEnvironmentCreationDialog.logic";

/** The project's setup form and its one creation, over the page that opened it. */
export function EnvironmentSetUpSheet({
  group,
  environments,
  flow,
  role,
  close,
  fallbackFocus,
  onStart,
  onResult,
}: {
  readonly group: Pick<CanonicalGroup, "groupId" | "name">;
  readonly environments: ReadonlyArray<{ readonly item: ZeropsCandidate | undefined }>;
  readonly flow: ZeropsProjectFlow | undefined;
  readonly role: "stage" | "prod";
  readonly close: () => void;
  readonly fallbackFocus?: () => HTMLElement | null;
  readonly onStart?: () => void;
  readonly onResult: (run: EnvironmentCreationRun) => void;
}) {
  const { groupId, name } = group;
  const tier = role === "prod" ? "production" : "stage";
  const kind = roleProjectKind(role);
  const orgId = useAccountOrgId();
  const git = useGitEnvironmentFormInputs(orgId, groupId);
  const recipe = useZeropsGroupRecipe({ appId: groupId, tier, enabled: true });
  const change = newMateRecipeChange({ flow, mateName: () => undefined });
  const openReview = useOpenReview();
  const { listing } = useZeropsCandidates();
  const candidates = useMemo(() => heldCandidates(listing).rows, [listing]);
  const taken = useTakenBotNames();
  const runCreation = useEnvironmentCreation();
  const members = environments.flatMap(({ item }) => (item === undefined ? [] : [{ item }]));

  return (
    <WithDraftPeople groupId={groupId} kind={kind}>
      {(people) => (
        <ZeropsEnvironmentCreationDialog
          access={(onChange) => (
            <ProjectAccessDraft
              groupId={groupId}
              kind={kind}
              label="Project access"
              onChange={onChange}
            />
          )}
          defaultName={proposedEnvironmentName({
            groupName: name,
            roleLabel: tier,
            taken: members.map(({ item }) => item.project.name),
          })}
          defaultTintFor={(name) => newMateTint(candidates, name)}
          defaultWithAgent={defaultAgentForRole(role)}
          fallbackFocus={fallbackFocus}
          forecast={orgId === null ? undefined : <ZeropsCreditForecast organizationId={orgId} />}
          git={git === undefined ? undefined : { ...git, onAdded: close }}
          groupName={name}
          onCancel={close}
          onCreate={(choice) => {
            close();
            onStart?.();
            void runCreation({ group, environments: members, role, choice }).then(onResult);
          }}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          onRecipeRetry={recipe.reread}
          onSetupChange={
            change === undefined
              ? undefined
              : () => {
                  close();
                  openReview({
                    kind: "change",
                    groupId,
                    repository: RECIPE_REPO,
                    number: change.number,
                  });
                }
          }
          open
          people={people}
          recipe={creationRecipe(recipe)}
          recipeRereading={recipe.rereading}
          role={role}
          takenBotNames={taken}
          tier={recipe.tier}
          tierServices={recipe.services}
        />
      )}
    </WithDraftPeople>
  );
}
