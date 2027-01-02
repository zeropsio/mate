/**
 * A project's Automation: its automated Mates, the sources that feed them, the month they spend and
 * how it all stands (`automationStanding`). Every surface that says anything of it reads it here.
 */
import { monthSpend } from "@t3tools/client-runtime/data";
import { orgMateRows, projectMates } from "@t3tools/client-runtime/data/projections/mate";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { sourceRows, webhookDisplay } from "../projectAutomation/projectAutomation.logic";
import { automationStanding } from "./automationStanding";
import { mateAutomation, type MateAutomationLine } from "../SidebarMateRow.logic";
import { slackRefusal } from "../../settings/taskSourcesSettings.logic";
import { appTakesIssuesAtom, appTasksWaitingAtom } from "~/state/zerops";

import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { NO_MATE_ROWS, rowFace, rowName } from "~/zerops/mateRowFallback";
import type { AutomatedKeyState } from "~/zerops/automatedMate.logic";
import { useAppIntake, useAutomatedKey } from "~/zerops/useAutomationSettings";
import { useAddAutomatedMates } from "~/zerops/newMate";
import { useBoardOffers } from "~/zerops/useBoardTasks";
import { useOrgRight } from "~/zerops/useHqOffers";
import { useAppTaskSource, useOrgTaskSource } from "~/zerops/useTaskSourceSettings";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";

/** One automated Mate of the pool, as its row draws it. */
export interface PoolMate {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId | undefined;
  /** What it is on, as HQ says it (`mateAutomation`): its row's line and face read it. */
  readonly automation: MateAutomationLine;
}

const NO_MATES = Atom.make<ReturnType<typeof projectMates.derive>>(undefined);

/**
 * The pool: the project's automated Mates, as HQ places them, each with what it is on, and
 * whether the listing is read whole, so a pool of none is known to be none.
 */
export function usePool(groupId: string): {
  readonly pool: ReadonlyArray<PoolMate>;
  readonly complete: boolean;
  /** Whether the organization holds the key they run on. */
  readonly key: AutomatedKeyState;
} {
  const { listing } = useZeropsCandidates();
  const key = useAutomatedKey();
  const held = useMemo(() => heldCandidates(listing), [listing]);
  const candidates = held.rows;
  // The application's automated Mates are HQ's list (`projectMates`), each drawn from its row.
  const orgId = useAccountOrgId();
  const members = useProjection(projectMates, orgId === null ? null : { orgId, groupId }, NO_MATES);
  const mateRows = useProjection(orgMateRows, orgId, NO_MATE_ROWS);
  const automatedIds = useMemo(
    () =>
      new Set(
        (members ?? []).flatMap((member) =>
          member.automated && member.projectId !== null ? [member.projectId] : [],
        ),
      ),
    [members],
  );
  const automated = useMemo(
    () =>
      candidates
        .filter((candidate) => automatedIds.has(candidate.project.id))
        .sort((a, b) =>
          rowName(mateRows, a.project.id).localeCompare(rowName(mateRows, b.project.id)),
        ),
    [candidates, automatedIds, mateRows],
  );
  const pool = automated.map((candidate) => {
    const { tint, shape } = rowFace(mateRows, candidate.project.id);
    return {
      projectId: candidate.project.id,
      name: rowName(mateRows, candidate.project.id),
      tint,
      shape,
      automation: mateAutomation(candidate.project.hq?.mate, key) ?? { task: null },
    };
  });
  // The pool is HQ's automated Mates: where HQ names none, it is none, whatever the listing
  // still reads; where it names some, it is whole once the listing is.
  return {
    pool,
    key,
    complete: members !== undefined && (automatedIds.size === 0 || held.complete),
  };
}

const WITHHELD = { state: "withheld" } as const;

/**
 * Where a project's tasks come from, read for who looks: every source for an Owner or Admin, the
 * GitHub one for anyone else, whom HQ refuses the rest.
 */
export function useProjectSources(groupId: string, shown = true) {
  const admin = useOrgRight("structure");
  const intake = useAppIntake(groupId);
  const reads = admin && shown;
  const app = reads ? groupId : null;
  const slack = useAppTaskSource("hqAppSlack", app);
  const discord = useAppTaskSource("hqAppDiscord", app);
  const webhooks = useAppTaskSource("hqAppWebhooks", app);
  const schedules = useAppTaskSource("hqAppSchedules", app);
  const orgSlack = useOrgTaskSource("hqSlack", reads);
  const orgDiscord = useOrgTaskSource("hqDiscord", reads);
  const connectedOf = (setting: (typeof orgSlack | typeof orgDiscord)["read"]["setting"]) =>
    setting.state === "known" ? setting.held.connected : undefined;
  const connected = {
    slack: connectedOf(orgSlack.read.setting),
    discord: connectedOf(orgDiscord.read.setting),
  };
  const refusal =
    orgSlack.read.setting.state === "known" ? slackRefusal(orgSlack.read.setting.held) : undefined;
  const sources = sourceRows({
    refusal,
    intake: intake.read.intake === null ? intake.read.answer : intake.read.intake,
    slack: admin ? slack.read.setting : WITHHELD,
    discord: admin ? discord.read.setting : WITHHELD,
    webhooks: admin ? webhookDisplay(webhooks.read).setting : WITHHELD,
    schedules: admin ? schedules.read.setting : WITHHELD,
    slackConnected: connected.slack,
    discordConnected: connected.discord,
  });
  return {
    /** Who may set them: the Owner and Admins. */
    admin,
    ...sources,
    connected,
    refusal,
    /** Each source's own read and writes, for its form. */
    controls: { intake, slack, discord, webhooks, schedules, orgSlack, orgDiscord },
  };
}

export type ProjectSourcesRead = ReturnType<typeof useProjectSources>;

/**
 * `whole`: its own page, which reads every source whatever HQ's navigation says. Elsewhere the
 * navigation decides: only where it names an automated Mate or a GitHub source are the rest read,
 * so a project without Automation asks nothing for it.
 */
export function useProjectAutomation(
  groupId: string,
  { whole = false }: { readonly whole?: boolean } = {},
) {
  const orgId = useAccountOrgId();
  const members = useProjection(projectMates, orgId === null ? null : { orgId, groupId }, NO_MATES);
  const { pool, key } = usePool(groupId);
  const automated = members?.filter((member) => member.automated) ?? [];
  const named = useAtomValue(appTakesIssuesAtom(groupId));
  const shown = whole || named || automated.length > 0;
  const sources = useProjectSources(groupId, shown);
  const limits = useOrgTaskSource("hqTaskLimits", shown);
  const waiting = useAtomValue(appTasksWaitingAtom(groupId));
  const addMates = useAddAutomatedMates();
  const mayPut = useBoardOffers(groupId)?.put;
  const month = limits.read.setting.state === "known" ? monthSpend(limits.read.setting.held) : null;
  const fed = sources.rows.filter((row) => row.kind !== "failed");
  const standing = automationStanding({
    mates: automated.length,
    coming: automated.some((member) => member.projectId === null || member.birth !== null),
    worked: pool.some(
      ({ automation }) => automation.task !== null || automation.last !== undefined,
    ),
    sources: fed.length,
    disconnected: fed.flatMap((row) =>
      (row.kind === "slack" || row.kind === "discord") && row.disconnected ? [row.kind] : [],
    ),
    waiting,
    key,
    budgetReached: month?.reached === true,
  });
  return {
    standing,
    /** Nothing of it is known to be set, and something is still being read. */
    reading: standing.kind === "none" && (members === undefined || sources.reading),
    pool,
    sources,
    waiting,
    month,
    limits,
    /** Asks for automated Mates here: their dialog, at the key first where there is none. */
    addMates: () => addMates(groupId),
    /** Asks for the key they run on, and nothing more. */
    setKey: () => addMates(groupId, { keyOnly: true }),
    /** HQ says the reader may put a task on the Board; `undefined` while that is read. */
    mayPut,
  };
}

export type ProjectAutomationRead = ReturnType<typeof useProjectAutomation>;
