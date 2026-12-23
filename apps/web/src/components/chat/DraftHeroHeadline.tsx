import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { useNewProjectDoor } from "~/zerops/addMateDoor";
import { shownHqMateDirectoryAtom, isListedMateEnvironment } from "@t3tools/client-runtime/data";
import type { ScopedProjectRef } from "@t3tools/contracts";
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { FolderPlusIcon } from "lucide-react";
import { type ReactNode, useId, useMemo } from "react";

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
import {
  mateIdentityPose,
  mateQuestion,
  type ZeropsMateIdentity,
  zeropsMateAt,
} from "~/zerops/mateIdentities";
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
import { draftHeroHeadlineKind } from "./DraftHeroHeadline.logic";
import { MateFace } from "../zerops/primitives";
import { mateFaceFor } from "@t3tools/client-runtime/data";

/** The headline over a new conversation's box. */
function DraftHeadline({
  headingLabel,
  kind,
  children,
}: {
  readonly headingLabel: string | undefined;
  readonly kind: ReturnType<typeof draftHeroHeadlineKind>;
  readonly children: ReactNode;
}) {
  return (
    <h1
      aria-label={headingLabel}
      // Its project still read: the line stands empty in its place, never "no project".
      aria-hidden={kind === "reading" ? true : undefined}
      className="mx-auto w-full max-w-5xl text-center font-normal text-title text-foreground tracking-tight sm:text-display"
    >
      {children}
    </h1>
  );
}

/** What stands over the box of a Mate nothing was asked yet: its face and its question. */
export function MateQuestion({
  mate,
  question,
}: {
  readonly mate: ZeropsMateIdentity;
  readonly question: string;
}) {
  const nowMs = useNowMs();
  return (
    <div className="flex flex-col items-center gap-5">
      {/* As large as through its arrival, so it hands over in place; smaller in a short window. */}
      <MateFace
        className="size-draft-face"
        shape={mate.shape}
        size={64}
        state={mateFaceFor(mate.connected, undefined, mateIdentityPose(mate, nowMs))}
        tint={mate.tint}
      />
      <DraftHeadline headingLabel={undefined} kind="question">
        {question}
      </DraftHeadline>
    </div>
  );
}

interface DraftHeroHeadlineProps {
  readonly activeProjectRef: ScopedProjectRef | null;
  readonly activeProjectTitle: string | null;
}

export function DraftHeroHeadline({
  activeProjectRef,
  activeProjectTitle,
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
  // question is what to build with it, its project unnamed.
  const mates = useZeropsMateDirectory();
  const whoLivesHere =
    activeProjectRef === null ? null : zeropsMateAt(mates, activeProjectRef.environmentId);
  const mate = whoLivesHere?.kind === "mate" ? whoLivesHere.mate : undefined;
  // A Chief's question is the organization's, never its own project's.
  const organization = useZeropsSessionOptional()?.activeOrganization?.name;
  const mateAsks =
    mate === undefined
      ? undefined
      : mate.chief === true
        ? chiefQuestion(mate.name, organization)
        : mateQuestion(mate);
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
  const hasResolvedProject = activeProjectTitle !== null;
  const canChooseProject = projectPickerEntries.length > 0;
  const kind = draftHeroHeadlineKind({
    hasResolvedProject,
    inEnvironment: activeProjectRef !== null,
    canChooseProject,
  });
  const selectorLabel = activeProjectDisplayName;
  const questionNamesProject = kind === "question";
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
      aria-label={activeProjectTitle === null ? undefined : "New project"}
      className="pointer-events-auto"
      disabled={newProjectWhy !== undefined}
      onClick={onNewProject}
      tone="picker"
    >
      {activeProjectTitle ?? addProjectLabel}
    </InlineButton>
  ) : (
    <span>{activeProjectTitle}</span>
  );

  // The composer hero is a sentence, so the heading's accessible name must be
  // a complete sentence too. The project picker is a control rendered inline
  // in the h1; without an explicit label its widget state bleeds into the
  // announced phrase.
  const projectSelectorText = canChooseProject
    ? (selectorLabel ?? "Choose a project")
    : (activeProjectTitle ?? addProjectLabel);
  const headingLabel =
    kind === "reading"
      ? undefined
      : hasResolvedProject
        ? whoLivesHere?.kind === "unknown"
          ? projectSelectorText
          : `What should we build in ${projectSelectorText}?`
        : canChooseProject || inlineNewProject
          ? `${projectSelectorText} to start`
          : noProjectHeading;

  // A Mate's question names no project: it waits for none to be read.
  if (mate !== undefined && mateAsks !== undefined)
    return <MateQuestion mate={mate} question={mateAsks} />;
  return (
    <div className="flex flex-col items-center gap-5">
      <MateMark playful className="h-16 w-auto sm:h-[72px]" />
      <div className="w-full">
        <DraftHeadline headingLabel={headingLabel} kind={kind}>
          {kind === "reading" ? (
            "\u00a0"
          ) : hasResolvedProject ? (
            whoLivesHere?.kind === "unknown" ? (
              // Neither question while who lives here is not known: the project alone.
              projectSelector
            ) : (
              <>What should we build in {projectSelector}?</>
            )
          ) : canChooseProject || inlineNewProject ? (
            <>{projectSelector} to start</>
          ) : (
            noProjectHeading
          )}
        </DraftHeadline>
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
      </div>
    </div>
  );
}
