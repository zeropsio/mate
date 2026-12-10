import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import { projectStepFixed, type ProjectStep } from "@t3tools/client-runtime/data/projectStep";
import {
  repositoryLines,
  type RepositoryLinesRead,
} from "@t3tools/client-runtime/data/projections/project";
import {
  projectMatesInOrder,
  type ProjectMate,
} from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import { useMemo, type ReactElement } from "react";

import { AddMateCard, useProjectMateCards } from "~/components/settingsNext/mates/MatesSection";
import { EnvironmentSetupCards } from "~/components/zerops/EnvironmentSetupCards";
import { useOverviewProjectAccess } from "~/components/settingsNext/access/useProjectAccess";
import { useProjectSpend } from "~/components/zerops/projects/ProjectSpend";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { placeRowsAtom, projectStepAtom } from "~/zerops/applicationFlow";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useProjectName } from "~/zerops/projectDoor";
import { useNowMs } from "~/zerops/useNowMs";
import { useProjectDevWork } from "~/components/zerops/system/useProjectDevWork";

import {
  Overview,
  overviewTabLink,
  type OverviewAccess,
  type OverviewMates,
  type OverviewSpend,
} from "./Overview";
import { OverviewPlaces } from "./OverviewPlaces";

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);
const NO_LINES = Atom.make<RepositoryLinesRead>({
  read: "reading",
  lines: [],
  together: undefined,
});

/**
 * The project's Overview over its owners' answers: the next step (`projectStep`), Places
 * (`placeRows`, `devWork`), Mates (`mateCards`), Access, Spend and Code (`repositoryLines`).
 */
export function ProjectOverview({
  application,
  groupId,
  askRead,
  when,
}: {
  readonly application: ApplicationPlaces;
  readonly groupId: string;
  /** Asks for read access to a place the reader cannot reach. */
  readonly askRead: (projectId: string) => void;
  /** Moments on the reader's clock (`useAddressTime`). */
  readonly when: (at: string | undefined, prefix?: string) => string | undefined;
}) {
  const orgId = useAccountOrgId();
  const held = useAtomValue(projectStepAtom(groupId));
  const failing = held.kind === "step" && held.step.kind === "failing";
  const [fixer] = useFixMates(failing ? { projectId: groupId, groupId } : undefined, "operated");
  const read = projectStepFixed(held, fixer?.name);
  const step = read.kind === "step" ? read.step : undefined;
  const { stepLink, onStep } = useStepPress(
    groupId,
    application.release.onReview,
    step,
    fixer?.mateProjectId,
  );

  const members = useProjection(
    projectMatesInOrder,
    orgId === null ? null : { orgId, groupId },
    NO_PROJECT_MATES,
  );
  const cards = useProjectMateCards(groupId, false);
  const mates: OverviewMates =
    cards.read === "reading"
      ? { kind: "reading", count: members?.length }
      : {
          kind: "cards",
          whoseTogether: cards.whoseTogether,
          cards: cards.cards,
          add: <AddMateCard groupId={groupId} wide />,
        };

  const projectAccess = useOverviewProjectAccess(groupId);
  const { people } = projectAccess;
  const access: OverviewAccess =
    people.kind === "ready"
      ? {
          kind: "people",
          people: people.count,
          faces: people.faces.map(({ key, name, avatarUrl }) => ({ key, name, avatarUrl })),
          granted: people.granted,
          merging: projectAccess.merging.words,
        }
      : people.kind === "unreadable"
        ? { kind: "unavailable", line: people.line }
        : { kind: "reading" };

  const { state: spendRead, places: totals } = useProjectSpend({ appId: groupId });
  const spend: OverviewSpend =
    spendRead.kind === "unknown"
      ? { kind: "hidden" }
      : spendRead.kind === "loading" || totals === undefined
        ? { kind: "reading" }
        : {
            kind: "spent",
            series: spendRead.series,
            parts: {
              production: totals.productionUsd,
              stages: totals.stagesUsd,
              mates: totals.devUsd,
            },
          };

  const now = useNowMs(false);
  const code = useProjection(
    repositoryLines,
    orgId === null ? null : { orgId, appId: groupId, now },
    NO_LINES,
  );

  const name = useProjectName(groupId);
  const dev = useProjectDevWork(groupId, application);
  const places = useAtomValue(placeRowsAtom(groupId));
  const setupGroups = useMemo(() => [{ groupId, name: name ?? "this project" }], [groupId, name]);
  return (
    <Overview
      access={access}
      code={code}
      open={overviewTabLink(groupId)}
      mates={mates}
      places={
        <OverviewPlaces
          askRead={askRead}
          dev={dev}
          groupId={groupId}
          soleMate={members?.length === 1 ? (members[0]?.projectId ?? undefined) : undefined}
          when={when}
        />
      }
      setups={<EnvironmentSetupCards groups={setupGroups} />}
      spend={spend}
      onStep={onStep}
      held={
        read.kind === "reading" ||
        places.read === "reading" ||
        dev === undefined ||
        dev.draftsUnread === true ||
        cards.read === "reading"
      }
      step={read.kind === "reading" ? "held" : step}
      stepLink={stepLink}
    />
  );
}

/** The step's press: the link its target opens, or what pressing it runs. */
function useStepPress(
  groupId: string,
  onReview: (from: HTMLElement) => void,
  step: ProjectStep | undefined,
  fixer: string | undefined,
): {
  readonly stepLink?: ReactElement | undefined;
  readonly onStep?: ((from: HTMLElement) => void) | undefined;
} {
  const askFix = useAskMateToFix();
  if (step === undefined) return {};
  const { target, problem } = step;
  switch (target.kind) {
    case "release":
      return { onStep: onReview };
    case "board":
      return {
        stepLink: (
          <Link params={{ groupId }} search={{ work: target.work }} to="/group/$groupId/board" />
        ),
      };
    case "place":
      return {
        stepLink: (
          <Link
            params={{ groupId }}
            search={{ tab: "places", place: target.key }}
            to="/group/$groupId/settings"
          />
        ),
      };
    case "fix":
      return fixer === undefined || problem === undefined
        ? {}
        : { onStep: () => askFix(fixer, problem) };
  }
}
