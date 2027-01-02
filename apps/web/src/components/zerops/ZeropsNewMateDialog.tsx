/**
 * The New Mate dialog itself (`ZeropsNewMateHost.tsx`), loaded the first time a Mate is asked for.
 */
import { useSharedBirths } from "~/zerops/sharedBirths";
import { NO_MATE_ROWS, rowStopped } from "~/zerops/mateRowFallback";
import { orgMateRows } from "@t3tools/client-runtime/data/projections/mate";
import { generateBotName, newMateTint, recordedMateFace } from "@t3tools/client-runtime/zerops";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useNavigate } from "@tanstack/react-router";
import { usePreloadMateViews } from "~/zerops/usePreloadMateViews";
import { useMemo, useState } from "react";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";

import { randomUUID } from "~/lib/utils";
import { configuredHq } from "~/zerops/accountHq";
import { useCreationReadsTrouble } from "~/zerops/creationReads";
import { beginCreation, refuseAddHere } from "~/zerops/creations";
import {
  AUTOMATED_MATES_ID,
  AUTOMATED_MATES_SHOWN,
  useNewMateDialog,
  type NewMateAgain,
} from "~/zerops/newMate";
import { useAppsChanges, useMateNames } from "~/zerops/projectFlows";
import {
  creationRunId,
  newProjectView,
  recipeManaged,
  recipeRuntimes,
} from "~/zerops/newProjectBirth";
import {
  useEnvironmentCreation,
  type EnvironmentCreationChoice,
} from "~/zerops/useEnvironmentCreation";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useAwaitsYourSignIn } from "~/zerops/useAwaitsYourSignIn";
import { useTakenBotNames, useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { useZeropsGroupRecipe } from "~/zerops/useZeropsGroupRecipe";
import { useProjectsInventory } from "~/zerops/projectsInventory";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useAppIntake, useOrgAiKeys } from "~/zerops/useAutomationSettings";
import { automatedKeyState } from "~/zerops/automatedMate.logic";
import { useAppTaskSource, useOrgTaskSource } from "~/zerops/useTaskSourceSettings";

import {
  AddAutomatedMatesForm,
  NoAutomatedKey,
  type AddAutomatedMatesFormProps,
  type AutomatedMateChoice,
} from "./AddAutomatedMatesForm";
import { automatedMatesTitle, automatedSourcesWords } from "./addAutomatedMates.logic";
import { ProjectAccessDraft } from "./projects/ProjectPeople";
import { ProjectLimit } from "./ZeropsCreditForecast";
import { ZeropsEnvironmentCreationDialog } from "./ZeropsEnvironmentCreationDialog";
import { creationRecipe, recipeChangeView } from "./ZeropsEnvironmentCreationDialog.logic";
import { newMateProject } from "./ZeropsNewMateHost.logic";
import {
  newMateDoor,
  newMateDoorMates,
  newMateRecipeChange,
  type NewMateDoorAction,
  type NewMateDoorClosed,
} from "@t3tools/client-runtime/zerops/newMateDoor";
import { useAddMateOffer, useHqStructure, useOrgOffers } from "../../zerops/useHqOffers";

const BY_NAME = { order: "name" } as const;

/** What Add waits on, the names and the recipe, is all HQ's to answer. */
const NAMES_AND_RECIPE = { hq: true, zerops: false } as const;

/** The dialog while it is asked for: who the Mate is, then — Add — where it lands. */
export function NewMateDialog({
  groupId,
  create,
  again,
}: {
  readonly groupId: string;
  readonly create: ReturnType<typeof useEnvironmentCreation>;
  /** An Add started over: its name, its environment's and its tint, there to change. */
  readonly again?: NewMateAgain | undefined;
}) {
  const { activeOrganization } = useZeropsSession();
  const { listing } = useZeropsCandidates();
  const candidates = useMemo(() => heldCandidates(listing).rows, [listing]);
  // A Mate's name must be new on the account, not just in the project: it is what the left menu
  // calls the row, and two Adas is two of nothing.
  const taken = useTakenBotNames();
  const unanswered = useCreationReadsTrouble(NAMES_AND_RECIPE);
  // The project as the menu's tree draws it (`useProjectsInventory`): the Mates HQ is making count.
  // One HQ lists with no member, which the menu does not draw, is opened over all the same.
  const { groups } = useProjectsInventory(candidates, BY_NAME);
  const structure = useHqStructure();
  const project = useMemo(
    () => newMateProject(groupId, groups, structure),
    [groupId, groups, structure],
  );
  // The application's changes, open and landed, held while the door is drawn.
  const { changes } = useAppsChanges(useMemo(() => [groupId], [groupId]));
  const appChanges = changes.get(groupId);
  const mateNames = useMateNames();
  const recipe = useZeropsGroupRecipe({
    appId: groupId,
    tier: "mate",
    enabled: true,
  });
  // Who sets the project up and writes its recipe: its Mates, listed and coming — one waiting for
  // the viewer's sign-in says so.
  const awaitsYourSignIn = useAwaitsYourSignIn();
  const births = useSharedBirths();
  const rows = useProjection(orgMateRows, useAccountOrgId(), NO_MATE_ROWS);
  const mates = useMemo(
    () =>
      project === undefined
        ? []
        : newMateDoorMates({
            environments: project.environments,
            pending: project.group.pending,
            awaitsYourSignIn,
            birthOn: (projectId) => births.some((birth) => birth.projectId === projectId),
            stopped: (projectId) => rowStopped(rows, projectId),
          }),
    [awaitsYourSignIn, births, project, rows],
  );
  const openMate = useOpenMate();
  // Only a first candidate: the form offers it once every name is read and it is still free.
  const [defaultBotName] = useState(() =>
    generateBotName(taken.names, (bytes) => crypto.getRandomValues(bytes)),
  );
  const dismiss = useNewMateDialog((state) => state.dismiss);
  const navigate = useNavigate();
  usePreloadMateViews();

  const addOffer = useAddMateOffer()(groupId);
  // Once offered, a dropped stream never shuts the form over what is filled in: the press asks.
  const [offered, setOffered] = useState(false);
  if (addOffer.kind === "allowed" && !offered) setOffered(true);
  // The dialog is on automated Mates: turned to from its first setting, the Mate on show their
  // first, or asked for them from the start (a schedule that needs one, an Add started over).
  const [automated, setAutomated] = useState<{
    readonly first: AutomatedMateChoice | undefined;
    readonly turned: boolean;
  } | null>(() =>
    again?.automated !== true
      ? null
      : {
          first:
            again.botName === undefined
              ? undefined
              : { name: again.botName, face: { tint: again.tint, shape: again.shape } },
          turned: false,
        },
  );
  // Whether the organization holds the API key automated Mates run on, without which none is
  // added. An HQ that keeps no organization keys can't make them. Read from the app's root once
  // signed in, it is known before their first frame.
  const automatedKey = automatedKeyState(useOrgAiKeys(automated !== null).read.keys);
  const setsKey = useOrgOffers()("add_automated_mate").kind === "allowed";
  if (project === undefined) return null;
  const { group } = project;
  const door = newMateDoor({
    groupName: group.name,
    recipe: recipe.state,
    mates,
    change: newMateRecipeChange({
      flow: appChanges === undefined ? undefined : { ...appChanges, changesKnown: true },
      mateName: (projectId) =>
        mates.find((mate) => mate.projectId === projectId)?.name ?? mateNames.get(projectId),
    }),
    rereading: recipe.rereading,
  });
  const closed: NewMateDoorClosed | undefined =
    addOffer.kind === "refused" || (addOffer.kind === "unknown" && !offered)
      ? {
          kind: "closed",
          reason: addOffer.kind === "refused" ? addOffer.reason : "Checking your access…",
          action: undefined,
        }
      : door.kind === "closed"
        ? door
        : undefined;

  /**
   * Starts one Mate's Add: one Create at HQ, whose birth HQ runs, so the dialog gives way at once
   * and the tab may close. Each *Try again* sends the same Create, under the same birth id, as its
   * next press (`creationRunId`). Its creation's id, or `null` where nothing started.
   */
  const begin = (choice: EnvironmentCreationChoice): string | null => {
    if (activeOrganization === null || addOffer.kind === "refused") return null;
    if (
      choice.recipe.kind === "tier"
        ? recipe.tier === undefined || choice.recipe.revision !== recipe.tier.revision
        : recipe.state !== "absent"
    )
      return null;
    const { name } = choice;
    const face = choice.face ?? recordedMateFace(undefined);
    const tier = choice.recipe.kind === "tier" ? choice.recipe.tierFacts : undefined;
    // Its own id, its view's: a random one, as a New project's group's.
    const id = randomUUID();
    const organizationId = activeOrganization.id;
    beginCreation({
      ask: {
        organizationId,
        creator: activeOrganization.membershipId,
        birthId: id,
        name: group.name,
        botName: name,
        face,
        locationId: null,
        agents: [],
        adds: {
          appId: group.groupId,
          // Named from the press, so its copy's and its workspace's lines stand before the
          // plan is heard.
          managed: tier === undefined ? undefined : recipeManaged(tier),
          runtimes: tier === undefined ? undefined : recipeRuntimes(tier),
          ...(choice.automated === true ? { automated: true as const } : {}),
        },
      },
      hq: configuredHq(),
      now: Date.now(),
      // HQ's answer to the Create is its step's (`creationSteps`); what stopped it here before
      // anything was sent — the plan, the group's agents — is this tab's to say.
      run: (held) =>
        void create({
          group,
          role: "dev",
          choice,
          creationId: creationRunId(held),
          birthId: held.ask.birthId,
        }).then(
          (run) => {
            if (run.kind === "refused" && run.reason !== null)
              refuseAddHere(held.ask.birthId, run.reason);
          },
          (cause: unknown) => refuseAddHere(held.ask.birthId, zeropsErrorMessage(cause)),
        ),
    });
    return id;
  };
  const onDoorAction = (action: NewMateDoorAction) => {
    if (action.kind === "retry") {
      recipe.reread();
      return;
    }
    // The dialog gives way to where the recipe is: its change, or the Mate writing it.
    dismiss();
    if (action.kind === "change") void navigate(recipeChangeView(group.groupId, action.number));
    else openMate({ projectId: action.projectId });
  };

  const noKey = automatedKey === "missing";
  const back = automated?.turned === true ? () => setAutomated(null) : undefined;
  return (
    <ProjectLimit organizationId={activeOrganization?.id ?? null}>
      {(forecast) => (
        <ZeropsEnvironmentCreationDialog
          access={(held, mate = "") => (
            <ProjectAccessDraft
              addLabel="Add people to this Mate"
              groupId={group.groupId}
              held={held}
              kind="mate"
              label={`Who can work with ${mate.length === 0 ? "this Mate" : mate}`}
              look="page"
            />
          )}
          {...(forecast === undefined ? {} : { forecast })}
          automated={
            automated === null
              ? undefined
              : {
                  title: automatedMatesTitle(group.name, noKey),
                  form: noKey ? (
                    <NoAutomatedKey
                      onBack={back}
                      onSetKey={
                        setsKey
                          ? () => {
                              // The dialog gives way to where the key is set.
                              dismiss();
                              void navigate({ to: "/settings/automation" });
                            }
                          : undefined
                      }
                    />
                  ) : (
                    <AutomatedMates
                      first={automated.first}
                      forecast={forecast}
                      groupId={group.groupId}
                      groupName={group.name}
                      onBack={back}
                      onCreate={(choice) => {
                        for (const mate of choice.mates)
                          begin({
                            name: mate.name,
                            face: mate.face,
                            withAgent: true,
                            recipe: choice.recipe,
                            automated: true,
                          });
                        dismiss();
                        // Asked for where something needs them (a schedule in a chat), the person
                        // stays there; added from *Add a Mate*, they land where the new ones stand,
                        // as on a new Mate's own page.
                        if (automated?.turned === true)
                          void navigate({
                            to: "/group/$groupId/settings",
                            params: { groupId: group.groupId },
                            hash: AUTOMATED_MATES_ID,
                            hashScrollIntoView: AUTOMATED_MATES_SHOWN,
                          });
                      }}
                      propose={(names) =>
                        generateBotName([...taken.names, ...names], (bytes) =>
                          crypto.getRandomValues(bytes),
                        )
                      }
                      recipe={recipe}
                      takenBotNames={taken}
                      tintFor={(name) => newMateTint(candidates, name)}
                      unanswered={unanswered}
                    />
                  ),
                }
          }
          closed={closed}
          // The Mate's own name, its project's built from it: started over, the name it was asked with.
          askedName={again?.botName}
          defaultName={defaultBotName}
          defaultTintFor={(name) =>
            again?.botName !== undefined && name === again.botName
              ? again.tint
              : newMateTint(candidates, name)
          }
          defaultShapeFor={(name) =>
            again?.botName !== undefined && name === again.botName ? again.shape : undefined
          }
          groupName={group.name}
          // Add lands on the new Mate's page, which takes the focus.
          landsElsewhere
          onAutomated={(first) => setAutomated({ first, turned: true })}
          onCancel={dismiss}
          onCreate={(choice) => {
            const id = begin(choice);
            if (id === null) return;
            dismiss();
            void navigate(newProjectView(id));
          }}
          onDoorAction={onDoorAction}
          onOpenChange={(open) => {
            if (!open) dismiss();
          }}
          open
          proposeAnotherName={(current) =>
            generateBotName([...taken.names, current], (bytes) => crypto.getRandomValues(bytes))
          }
          takenBotNames={taken}
          unanswered={unanswered}
          tier={recipe.tier}
          recipe={creationRecipe(recipe)}
        />
      )}
    </ProjectLimit>
  );
}

/**
 * The dialog's automated state: the project's sources and the limits on a task are read while it
 * is on show (`AddAutomatedMatesForm`).
 */
function AutomatedMates({
  groupId,
  recipe,
  ...form
}: Omit<AddAutomatedMatesFormProps, "tier" | "tierLoading" | "sources" | "limits"> & {
  readonly groupId: string;
  readonly recipe: ReturnType<typeof useZeropsGroupRecipe>;
}) {
  const intake = useAppIntake(groupId).read.intake;
  const slack = useAppTaskSource("hqAppSlack", groupId).read.setting;
  const discord = useAppTaskSource("hqAppDiscord", groupId).read.setting;
  const webhooks = useAppTaskSource("hqAppWebhooks", groupId).read.setting;
  const schedules = useAppTaskSource("hqAppSchedules", groupId).read.setting;
  const limits = useOrgTaskSource("hqTaskLimits").read.setting;
  return (
    <AddAutomatedMatesForm
      {...form}
      limits={limits.state === "known" ? limits.held : undefined}
      sources={automatedSourcesWords({ intake, slack, discord, webhooks, schedules })}
      tier={recipe.tier}
      tierLoading={creationRecipe(recipe) === "reading"}
    />
  );
}
