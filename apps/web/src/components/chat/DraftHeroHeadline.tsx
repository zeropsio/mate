import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { useNewProjectDoor } from "~/zerops/addMateDoor";
import {
  shownHqMateDirectoryAtom,
  isListedMateEnvironment,
  projectList,
} from "@t3tools/client-runtime/data";
import type { ScopedProjectRef } from "@t3tools/contracts";
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { FolderPlusIcon } from "lucide-react";
import { useId, useMemo } from "react";

import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useClientSettings } from "~/hooks/useSettings";
import { selectProjectGroupingSettings } from "~/logicalProject";
import {
  buildSidebarProjectPickerEntries,
  buildSidebarProjectSnapshots,
  sortProjectGroupsByActivity,
} from "~/sidebarProjectGrouping";
import { useProjects, useThreadShells } from "~/state/entities";
import { useZeropsEnvironmentNames } from "~/zerops/useZeropsEnvironmentNames";
import { chiefQuestion } from "@t3tools/client-runtime/zerops/chief";
import { mateIdentityPose, zeropsMateAt } from "~/zerops/mateIdentities";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { useNowMs } from "~/zerops/useNowMs";
import { useZeropsMateDirectory } from "~/zerops/useZeropsMates";
import { useEnvironments, usePrimaryEnvironmentId } from "~/state/environments";
import {
  Menu,
  MenuItem,
  MenuItemText,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { InlineButton } from "../ui/button";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger, TooltipWhole } from "../ui/tooltip";
import { MateMark } from "../MateMark";
import { MateFace } from "../zerops/primitives";
import { PersonaFailure, PersonaWay, personaWayWords } from "../persona/PersonaAsk";
import type { MatePersonaView } from "../persona/useMatePersonaAsk";
import { mateFaceFor } from "@t3tools/client-runtime/data";
import { draftHeroHeadlineKind, draftHeroProjectName } from "./DraftHeroHeadline.logic";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";

const NO_PROJECTS = Atom.make(projectList.unread);

interface DraftHeroHeadlineProps {
  readonly activeProjectRef: ScopedProjectRef | null;
  readonly activeProjectTitle: string | null;
  /**
   * How the Mate works with its person, where it may be chosen here: the Mate's question ends
   * with it ("…, its own way?"), its words the choice.
   */
  readonly persona?: MatePersonaView | null;
}

export function DraftHeroHeadline({
  activeProjectRef,
  activeProjectTitle,
  persona = null,
}: DraftHeroHeadlineProps) {
  const allProjects = useProjects();
  const directory = useAtomValue(shownHqMateDirectoryAtom);
  const projects = useMemo(
    () =>
      allProjects.filter((project) => isListedMateEnvironment(directory, project.environmentId)),
    [allProjects, directory],
  );
  const threads = useThreadShells();
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  const projectSortOrder = useClientSettings((settings) => settings.sidebarProjectSortOrder);
  const handleNewThread = useNewThreadHandler();
  // One environment is one Zerops project: the picker names the project, not
  // the workspace folder, which is "www" in every container.
  const zeropsEnvironmentNames = useZeropsEnvironmentNames();
  // Where a Mate lives, the draft is the Mate's: its own face, and the
  // question is what it should do on its project.
  const mates = useZeropsMateDirectory();
  const whoLivesHere =
    activeProjectRef === null ? null : zeropsMateAt(mates, activeProjectRef.environmentId);
  const mate = whoLivesHere?.kind === "mate" ? whoLivesHere.mate : undefined;
  // The Mate's project as HQ names its application; unread until HQ's navigation is.
  const projectNames = useProjection(projectList, useAccountOrgId(), NO_PROJECTS).names;
  const mateProject = mate?.groupId === undefined ? undefined : projectNames[mate.groupId];
  // A Chief's question is the organization's, never its own project's.
  const organization = useZeropsSessionOptional()?.activeOrganization?.name;
  const chiefAsks = mate?.chief === true ? chiefQuestion(mate.name, organization) : undefined;
  const nowMs = useNowMs();
  const navigate = useNavigate();
  const newProject = useNewProjectDoor();
  const onNewProject =
    newProject.kind === "offered"
      ? () => {
          void navigate({ to: "/zerops/new" });
        }
      : undefined;
  const newProjectWhy = newProject.kind === "off" ? newProject.why : undefined;
  const newProjectWhyId = useId();
  const showsNewProject = onNewProject !== undefined || newProjectWhy !== undefined;

  const environmentLabelById = useMemo(
    () =>
      new Map(
        environments.map((environment) => [environment.environmentId, environment.label] as const),
      ),
    [environments],
  );
  const projectGroups = useMemo(
    () =>
      sortProjectGroupsByActivity(
        buildSidebarProjectSnapshots({
          projects,
          settings: projectGroupingSettings,
          primaryEnvironmentId,
          resolveEnvironmentLabel: (environmentId) =>
            environmentLabelById.get(environmentId) ?? null,
        }),
        threads,
        projectSortOrder,
      ),
    [
      environmentLabelById,
      primaryEnvironmentId,
      projectGroupingSettings,
      projectSortOrder,
      projects,
      threads,
    ],
  );
  const projectPickerEntries = useMemo(
    () =>
      buildSidebarProjectPickerEntries({
        groups: projectGroups,
        preferredProjectRef: activeProjectRef,
      }),
    [activeProjectRef, projectGroups],
  );
  const projectEntryByKey = useMemo(
    () => new Map(projectPickerEntries.map((entry) => [entry.group.projectKey, entry] as const)),
    [projectPickerEntries],
  );
  const activeProjectGroup =
    activeProjectRef === null
      ? null
      : (projectGroups.find((group) =>
          group.memberProjectRefs.some(
            (projectRef) => scopedProjectKey(projectRef) === scopedProjectKey(activeProjectRef),
          ),
        ) ?? null);
  const activeProjectKey = activeProjectGroup?.projectKey ?? "";
  // The caller has already named the project the way the header does (a
  // Zerops project's own name over the workspace folder); the logical
  // group's name is the fallback, not the other way round.
  const activeProjectDisplayName = activeProjectTitle ?? activeProjectGroup?.displayName ?? null;
  const projectName = draftHeroProjectName({ mateProject, activeProjectTitle });
  const hasResolvedProject = projectName !== null;
  const canChooseProject = projectPickerEntries.length > 0;
  const kind = draftHeroHeadlineKind({
    hasResolvedProject,
    inEnvironment: activeProjectRef !== null,
    canChooseProject,
  });
  const selectorLabel = mateProject ?? activeProjectDisplayName;
  const questionNamesProject =
    kind === "question" &&
    chiefAsks === undefined &&
    (whoLivesHere?.kind === "unknown" || mate === undefined || mateProject !== undefined);
  const inlineNewProject =
    !canChooseProject &&
    ((kind === "no-project" && showsNewProject) ||
      (questionNamesProject && onNewProject !== undefined));
  const addProjectLabel = "Add a project";
  const noProjectHeading = "No project to start in yet";

  const projectSelector = canChooseProject ? (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            // The trigger's accessible name comes from its visible text (the
            // project title) so the hero sentence reads naturally: an
            // aria-label here would replace the title with an action phrase
            // mid-sentence and baffle screen-reader users.
            <MenuTrigger
              render={
                <InlineButton
                  className="pointer-events-auto min-w-0 max-w-64 align-baseline"
                  tone="picker"
                />
              }
            />
          }
        >
          <span className="min-w-0 truncate">{selectorLabel ?? "Choose a project"}</span>
        </TooltipTrigger>
        {selectorLabel ? <TooltipPopup side="top">{selectorLabel}</TooltipPopup> : null}
      </Tooltip>
      <MenuPopup align="center" className="max-h-80 overflow-y-auto">
        <MenuRadioGroup
          value={activeProjectKey}
          onValueChange={(value) => {
            const entry = projectEntryByKey.get(value as string);
            if (!entry || value === activeProjectKey) {
              return;
            }
            const project = entry.targetProject;
            // Changing the repo of a draft moves the typed content along:
            // the user started writing in the wrong project, not a new task.
            void handleNewThread(scopeProjectRef(project.environmentId, project.id), {
              replace: true,
              carryComposerContent: true,
            });
          }}
        >
          {projectPickerEntries.map(({ group, targetProject }) => {
            const target = zeropsMateAt(mates, targetProject.environmentId);
            const label =
              target.kind === "mate"
                ? target.mate.name
                : (zeropsEnvironmentNames?.get(targetProject.environmentId) ?? group.displayName);
            return (
              <MenuRadioItem key={group.projectKey} value={group.projectKey} closeOnClick>
                <TooltipWhole render={<span className="block min-w-0 truncate" />} side="top">
                  {label}
                </TooltipWhole>
              </MenuRadioItem>
            );
          })}
        </MenuRadioGroup>
        {showsNewProject ? (
          <>
            <MenuSeparator />
            <MenuItem
              aria-describedby={newProjectWhy === undefined ? undefined : newProjectWhyId}
              disabled={newProjectWhy !== undefined}
              onClick={onNewProject}
            >
              <FolderPlusIcon aria-hidden />
              {newProjectWhy === undefined ? (
                "New project"
              ) : (
                <MenuItemText
                  description={newProjectWhy}
                  descriptionId={newProjectWhyId}
                  label="New project"
                />
              )}
            </MenuItem>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  ) : inlineNewProject ? (
    <InlineButton
      aria-describedby={newProjectWhy === undefined ? undefined : newProjectWhyId}
      aria-label={projectName === null ? undefined : "New project"}
      className="pointer-events-auto"
      disabled={newProjectWhy !== undefined}
      onClick={onNewProject}
      tone="picker"
    >
      {projectName ?? addProjectLabel}
    </InlineButton>
  ) : (
    <span>{projectName}</span>
  );

  // The composer hero is a sentence, so the heading's accessible name must be
  // a complete sentence too. The project picker is a control rendered inline
  // in the h1; without an explicit label its widget state bleeds into the
  // announced phrase.
  const projectSelectorText = canChooseProject
    ? (selectorLabel ?? "Choose a project")
    : (projectName ?? addProjectLabel);
  // The Mate's question ends with how it works with its person, the words its choice.
  const wayLabel = persona === null ? "" : `, ${personaWayWords(persona)}`;
  const way =
    persona === null ? null : (
      <>
        , <PersonaWay align="center" view={persona} />
      </>
    );
  const headingLabel =
    kind === "reading"
      ? undefined
      : hasResolvedProject
        ? chiefAsks !== undefined
          ? chiefAsks
          : whoLivesHere?.kind === "unknown"
            ? projectSelectorText
            : mate === undefined
              ? `What should we build in ${projectSelectorText}?`
              : mateProject === undefined
                ? `What should ${mate.name} do${wayLabel}?`
                : `What should ${mate.name} do on ${mateProject}${wayLabel}?`
        : canChooseProject || inlineNewProject
          ? `${projectSelectorText} to start`
          : noProjectHeading;

  return (
    <div className="flex flex-col items-center gap-5">
      {mate === undefined ? (
        <MateMark playful className="h-16 w-auto sm:h-[72px]" />
      ) : (
        // The mark's height, so the headline stays put when the Mate is known.
        <MateFace
          shape={mate.shape}
          size={64}
          state={mateFaceFor(mate.connected, undefined, mateIdentityPose(mate, nowMs))}
          tint={mate.tint}
        />
      )}
      <div className="w-full">
        <h1
          aria-label={headingLabel}
          // Its project still read: the line stands empty in its place, never "no project".
          aria-hidden={kind === "reading" ? true : undefined}
          className="mx-auto w-full max-w-5xl text-center font-normal text-title text-foreground tracking-tight sm:text-display"
        >
          {kind === "reading" ? (
            "\u00a0"
          ) : hasResolvedProject ? (
            chiefAsks !== undefined ? (
              chiefAsks
            ) : whoLivesHere?.kind === "unknown" ? (
              // Neither question while who lives here is not known: the
              // project alone, which both of them name.
              projectSelector
            ) : mate === undefined ? (
              <>What should we build in {projectSelector}?</>
            ) : mateProject === undefined ? (
              <>
                What should {mate.name} do{way}?
              </>
            ) : (
              // The Mate's own project, named: the conversation is the Mate's, so there is no
              // other project to move it to from here.
              <>
                What should {mate.name} do on {mateProject}
                {way}?
              </>
            )
          ) : canChooseProject || inlineNewProject ? (
            <>{projectSelector} to start</>
          ) : (
            noProjectHeading
          )}
        </h1>
        {inlineNewProject && newProjectWhy !== undefined ? (
          <Text
            className="mt-2 text-center"
            id={newProjectWhyId}
            render={<p />}
            variant="description"
          >
            {newProjectWhy}
          </Text>
        ) : null}
        {persona === null || persona.failure === null ? null : (
          <div className="mt-2 flex justify-center text-center">
            <PersonaFailure view={persona} />
          </div>
        )}
      </div>
    </div>
  );
}
