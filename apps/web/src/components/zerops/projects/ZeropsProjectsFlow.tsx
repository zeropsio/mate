/**
 * The overview (round 5, "Mate Clean Overview"): a card per project with Mates, in a grid —
 * its name and address, its Mates, a release ready to go and production's one line
 * (`ProjectCards`); then the projects without a Mate as lines, each its name and production's
 * line; the containers no project holds as one folded group; and the organization's HQ as the
 * quiet line at the end.
 *
 * Structural only: every Mate row, verb, menu and panel is an injected slot the page fills (R5),
 * and what a card says is `groupFlow`'s and `projectCard.logic`'s. An account with no project yet
 * gets the invitation instead.
 */

import type {
  AppPlaceAddressRead,
  FlowPullRequest,
  GroupFlow,
  ReleaseFailure,
  ZeropsEnvironmentRole,
  CanonicalGroup,
} from "@t3tools/client-runtime/zerops";
import type { MatePart } from "@t3tools/client-runtime/zerops/mateParts";
import type { MateTintId } from "@t3tools/shared/brand";
import type { ReactNode } from "react";

import type { ProductionChip } from "../SidebarProductionChip.logic";
import type { PlaceVault } from "../vault/placeVault.logic";
import type { ZeropsRowAction } from "../ZeropsProjectRow.logic";
import { OverviewCardsStandIn } from "./OverviewStandIn";
import { OtherContainers, OtherProjects } from "./ProjectList";
import { ProjectCards } from "./ProjectCards";
import type { ProjectWait } from "./projectCard.logic";
import type { ChangesUnknown, RowMateActivity, UngroupedRow } from "./projectsView.logic";
import { Text } from "~/components/ui/text";

/** One group as the page lays it out: its flow and the carriers the slots draw. */
/** A stage being added, as its card's Stage line says it. */
export interface StageSettingUp {
  /** The step under way, in words; `undefined` before its plan is known. */
  readonly step: string | undefined;
  /** When the adding began; `null` before its first step started. */
  readonly startedAtMs: number | null;
}

export interface ProjectsFlowGroup<T> {
  readonly group: Omit<CanonicalGroup, "environments" | "production"> & {
    readonly environments: ReadonlyArray<{ readonly role: ZeropsEnvironmentRole | undefined }>;
  };
  readonly flow: GroupFlow;
  /** Its Mates' activity, HQ's word or their sockets', as the row's line reads it (`projectRowLine`). */
  readonly activities: ReadonlyArray<RowMateActivity>;
  /** Why its changes are not known, where they are not: the row says so (`projectRowLine`). */
  readonly changesUnknown?: ChangesUnknown | undefined;
  /**
   * Unread, and its read is out: its line holds a skeleton rather than a
   * claim. False for a group nobody will read (the organization's HQ not
   * known), whose line says what is known.
   */
  readonly awaiting: boolean;
  /**
   * Its changes are unread and their read is out (`flowStepsAwaiting`): its pull requests and
   * `main` hold a skeleton, whatever its deploys already say.
   */
  readonly changesAwaiting: boolean;
  /** The Mates' environments by project id, in the tree's order (`matesOf` pairs them). */
  readonly mates: ReadonlyMap<string, T>;
  /** Its stages and its production, by project id. */
  readonly stops: ReadonlyMap<
    string,
    { readonly item: T | undefined; readonly role: ZeropsEnvironmentRole | undefined }
  >;
  /** Anything else it holds — a dev box without a Mate, a dev/stage. */
  readonly others: ReadonlyArray<{
    readonly item: T;
    readonly role: ZeropsEnvironmentRole | undefined;
  }>;
  /** The newest code change that landed, which `main`'s step names. */
  readonly lastMerged: FlowPullRequest | undefined;
  /** The group's one line about itself — no name yet, or being set up. */
  readonly line: string | undefined;
  readonly placeholder: boolean;
}

/**
 * A project's own page in place of the overview: drawn by the page from the group the flow reads
 * and the same slots the cards fill, so a Mate's row, a change and a place say the same on both.
 */
export interface ProjectPageSlot {
  readonly groupId: string;
  /** The page's body, once the project is among the drawn ones. */
  readonly render: <T>(input: {
    readonly entry: ProjectsFlowGroup<T>;
    readonly props: ZeropsProjectsFlowProps<T>;
    /** Why the project takes no Mate now, known before the press: *Add a Mate* stands off with it. */
    readonly addMateWhy: string | null;
  }) => ReactNode;
  /** Why the project takes no Mate now, known before the press. */
  readonly addMateWhy?: string | null;
  /**
   * What the page says while the project is not among the drawn ones: `undrawn` where the tree
   * leaves it out for good (`ZeropsProjectsFlowProps.undrawn`), else while it is read.
   */
  readonly unread: (undrawn: boolean) => ReactNode;
}

/** A wait on a project's card: what waits, its Mate's face, and what its verb does. */
export interface CardWait {
  readonly wait: ProjectWait;
  readonly face: ReactNode;
  readonly onVerb: (from: HTMLElement) => void;
}

/**
 * A Mate still being created, on a card's or a page's row, as HQ's birth says it: one statement
 * that fits the row, its tone where the setup stopped, the birth's own page (which says why and who
 * can continue), and its ⋯.
 */
export interface ComingBirthRow {
  readonly line: string;
  /** Its setup stopped: the line is said in the menu row's amber. */
  readonly stopped: boolean;
  /** Opens the birth's own page. */
  readonly onOpen: (() => void) | undefined;
  readonly menu: ReactNode;
}

/** How a Mate is drawn where a surface lists it (`ZeropsProjectsFlowProps.renderMate`). */
export type MateLayout = "card" | "row" | "page-card";

export interface ZeropsProjectsFlowProps<T> {
  /** In the page's order. */
  readonly groups: ReadonlyArray<ProjectsFlowGroup<T>>;
  /** A standing that takes precedence over the project's places. */
  readonly heldWords?: ((groupId: string) => string | undefined) | undefined;
  /** The projects no group holds, with the one verb each row offers. */
  /** Source coverage for rows whose HQ placement has not been read. */
  readonly placementNotice?: string | undefined;
  /**
   * Placement is only on its way — no refusal, no outage: an account not started yet says nothing
   * for the beat it takes, so a reload paints no words it takes back.
   */
  readonly placementReading?: boolean | undefined;
  readonly ungrouped: ReadonlyArray<UngroupedRow<T>>;
  readonly getKey: (item: T) => string;
  readonly isMate: (item: T) => boolean;
  /**
   * A Mate — a `card` of its own among the containers no project holds, a `row` on its project's
   * overview card (`MateRow`), or a `page-card` in the grid of its project's own page (`MateCard`)
   * — with its change waiting for review (`review`) where it has one.
   */
  readonly renderMate: (
    item: T,
    options: {
      readonly layout: MateLayout;
      readonly parts: ReadonlyArray<MatePart>;
      readonly review?: FlowPullRequest | undefined;
      /**
       * On a card whose Waiting on you says what this Mate waits on the viewer for: its row is
       * never lifted and carries no verb of its own.
       */
      readonly quiet?: boolean | undefined;
      /** An optional spend readout at the end of a Mate's line. */
      readonly spent?: string | undefined;
      /** In Settings the card opens its configuration and the detail holds its verbs. */
      readonly settings?: { readonly onOpen?: () => void };
    },
  ) => ReactNode;
  readonly renderMateSettings: (item: T) => ReactNode;
  readonly workspaceVault: (item: T) => PlaceVault;
  readonly renderProjectSettings: (entry: ProjectsFlowGroup<T>) => ReactNode;
  readonly mateIsMine: (projectId: string) => boolean;
  /** A Mate's tint: the colour of its changes on the project's line. */
  readonly mateTint?: ((item: T) => MateTintId | undefined) | undefined;
  /** A pending shared birth's row, where HQ has one. */
  readonly renderComingBirth?: ((projectId: string) => ComingBirthRow | undefined) | undefined;
  /**
   * How a Mate opens into its conversation, wherever the list names it;
   * `undefined` where it cannot open yet (coming up, busy), and the name is
   * then still.
   */
  readonly openMate: (item: T) => (() => void) | undefined;
  /** An environment's row — a `ZeropsEnvironmentRow`. */
  readonly renderEnvironment: (item: T, role: ZeropsEnvironmentRole | undefined) => ReactNode;
  /**
   * The release's door on a card (*Review release*), drawn only where the release is offered to
   * the viewer (`releaseAvailable`).
   */
  readonly renderReleaseVerb?: ((entry: ProjectsFlowGroup<T>) => ReactNode) | undefined;
  /**
   * Whether that release waits on the viewer, as the one list says it (`projectReleaseWait`): it
   * stands among what waits on them. Where it does not — the project is somebody else's — the
   * same strip stands under "Ready for production", asking them nothing. Absent: it waits.
   */
  readonly releaseOnViewer?: ((entry: ProjectsFlowGroup<T>) => boolean) | undefined;
  /** The row's ··· menu: the project's quiet verbs, and its Mates' previews (`flow.mates`). */
  readonly renderGroupMenu: (entry: ProjectsFlowGroup<T>) => ReactNode;
  /** Re-probes the containers not answering. */
  readonly onRetryContainers: (items: ReadonlyArray<T>) => void;
  /** The organization's HQ, the page's quiet end (`ZeropsHqCard`). */
  readonly hqCard: ReactNode;
  /** The group whose card scrolls into view and pulses (`?group=`). */
  readonly focusGroup?: string | undefined;
  /**
   * What the menu's chips say of a project's places (`productionChip`), where the page has read
   * them; without it a card's foot says what the flow says.
   */
  readonly cardPlaces?:
    | ((entry: ProjectsFlowGroup<T>) => {
        readonly chip?: ProductionChip | undefined;
        readonly stageChips?: ReadonlyMap<string, ProductionChip | undefined> | undefined;
        readonly productionSince?: string | undefined;
        /** The newest release that failed since what production runs now. */
        readonly releaseFailure?: ReleaseFailure | undefined;
        readonly read?: AppPlaceAddressRead["flow"];
        readonly down?: ReadonlyMap<string, ReadonlyArray<string>> | undefined;
        /** Whether each stage has a publication in progress (`placeLines`). */
        readonly addressPending?: ReadonlyMap<string, boolean> | undefined;
        /** The release on its way rolls production back to this one (`placeLines`). */
        readonly rollsBackTo?: string | undefined;
        /** The stage runs every change a release would carry; `undefined` while unread. */
        readonly releaseOnStage?: boolean | undefined;
        /** When this tab's run began releasing (wall ms): production's line counts from it. */
        readonly releaseSince?: number | undefined;
      })
    | undefined;
  /**
   * A release or *Put it live* run on the project's production (`ProductionRun`): under way, live
   * for a while, or stopped with its one action — the project's, never a Mate's conversation's.
   */
  readonly renderProductionRun?: ((entry: ProjectsFlowGroup<T>) => ReactNode) | undefined;
  /** A project page's History: its releases, each with what it put live (`historyReleases`). */
  readonly renderHistory?: ((entry: ProjectsFlowGroup<T>) => ReactNode) | undefined;
  /**
   * Sets up a project's production, where it has none and HQ offers it to this person: its card
   * offers it where production is said (the owner, 2026-10-12: "why instead of 'no production'
   * empty state not have a button to setup prod"). `"busy"` while another environment is being
   * set up: the button stays, not to be pressed.
   */
  readonly setUpProduction?:
    | ((entry: ProjectsFlowGroup<T>) => (() => void) | "busy" | undefined)
    | undefined;
  /**
   * The line of a Mate that is also the project's stage, where one is (`applicationEnvironments`):
   * its card's Stage says it, as the project's *Environments* does, and offers no second stage.
   */
  readonly stageDevstage?: ((entry: ProjectsFlowGroup<T>) => string | undefined) | undefined;
  /**
   * A stage this page is adding to a project, while it is: the step under way and when the adding
   * began (`environmentSetupStep`), said on the card's Stage line, where the stage stands — never in a card
   * of its own at the page's foot.
   */
  readonly stageSettingUp?:
    | ((entry: ProjectsFlowGroup<T>) => StageSettingUp | undefined)
    | undefined;
  /**
   * *Add a Mate* at the foot of a card's Mates, where the person may add one — and why it stands
   * off where that is known before the press.
   */
  readonly addMate?:
    | ((
        entry: ProjectsFlowGroup<T>,
      ) => { readonly onAdd: () => void; readonly why: string | null } | undefined)
    | undefined;
  /**
   * *Set up Mate* on each project HQ offers it on that has no Mate's row to wear it
   * (`plainSetUpCandidates`).
   */
  readonly setUpMate?:
    | ((entry: ProjectsFlowGroup<T>) => ReadonlyArray<{
        readonly key: string;
        readonly label: string;
        readonly disabled: boolean;
        readonly onPress: () => void;
      }>)
    | undefined;
  /**
   * What waits on the viewer in a project beside its release (`projectWaits`), each with its
   * Mate's face and what its one verb does — lifted on its card.
   */
  readonly cardWaits?: ((entry: ProjectsFlowGroup<T>) => ReadonlyArray<CardWait>) | undefined;
  /**
   * A broken production as what waits on the viewer: who would fix it — their own Mate in the
   * project (`useAskMateToFix`) — or none, and what its verb does: asks that Mate, or opens the
   * place's page.
   */
  readonly placeFix?:
    | ((
        entry: ProjectsFlowGroup<T>,
      ) =>
        | { readonly fixer: string | undefined; readonly onVerb: (from: HTMLElement) => void }
        | undefined)
    | undefined;
  /**
   * Opens a place's vault over the page (`usePlaceVaultDrawer`): each place line that has one
   * (`placeVaultOf`) ends in its Vault door. None where the account reads no organization.
   */
  readonly openPlaceVault?: ((place: PlaceVault) => void) | undefined;
  /** One project's own page in place of the overview (`ProjectPageSlot`). */
  readonly page?: ProjectPageSlot | undefined;
  /** The applications HQ knows that the tree leaves out (`MenuTree.undrawn`). */
  readonly undrawn?: ReadonlyArray<string> | undefined;
}

/** What a container outside every project shows on the overview for: it needs the person. */
const CONTAINER_NEEDS_PERSON: ReadonlySet<ZeropsRowAction["kind"]> = new Set([
  "enable",
  "retry-probe",
  "start",
  "restart",
]);

export function ZeropsProjectsFlow<T>(props: ZeropsProjectsFlowProps<T>) {
  const { groups, ungrouped, focusGroup, page, undrawn } = props;
  if (page !== undefined) {
    const entry = groups.find((candidate) => candidate.group.groupId === page.groupId);
    return (
      <div
        aria-label="Project"
        className="@container/flow flex flex-col gap-4"
        data-zerops-surface="projects-flow"
        role="region"
      >
        {entry === undefined
          ? page.unread(undrawn?.includes(page.groupId) === true)
          : page.render({ entry, props, addMateWhy: page.addMateWhy ?? null })}
      </div>
    );
  }
  // Containers no project holds are the organization's inner workings, and HQ is Settings': the
  // overview names a container only while it needs the person — no Mate enabled yet, not
  // answering, stopped — or while HQ holds no record of its Mate and they may take it in.
  const containers = ungrouped.filter(
    (row) => row.outsideHq || CONTAINER_NEEDS_PERSON.has(row.action),
  );
  // With nothing drawn, why: placement still on its way says so once it takes a beat — never on a
  // quick reload — and HQ's trouble says so at once, with HQ's card.
  const empty = groups.length === 0 && containers.length === 0;

  return (
    <div
      aria-label="Projects"
      // The list sizes itself to its own width, not the window's: the left
      // menu takes a share of the window the page never gets.
      className="@container/flow flex flex-col gap-4"
      data-zerops-surface="projects-flow"
      role="region"
    >
      {!empty || props.placementNotice === undefined ? null : props.placementReading === true ? (
        <OverviewCardsStandIn />
      ) : (
        <>
          <Text render={<p />} variant="description" role="status">
            {props.placementNotice}
          </Text>
          {props.hqCard}
        </>
      )}
      <ProjectCards
        focusGroup={focusGroup}
        groups={groups.filter((entry) => entry.flow.mates.length > 0)}
        props={props}
      />
      <OtherProjects
        groups={groups.filter((entry) => entry.flow.mates.length === 0)}
        props={props}
      />
      <OtherContainers props={props} rows={containers} />
    </div>
  );
}
