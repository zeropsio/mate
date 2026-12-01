/**
 * A project's own page, in the place page's frame: the project's overview. A header (its state
 * beside its name where not calm, the Board's door with what waits there), then going live or its
 * places, its Mates (the automated ones among them, and the door that adds either), then what is
 * set up once: Access (who has access, who can merge), Code, Spend.
 * The work itself (what waits on the person, changes, the next release) is the Board's. It reads
 * the group the overview's flow reads and draws through the same slots and system components its
 * card does, so a place and a Mate say the same on both; nothing on it is said twice.
 */
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { ZeropsMateVerb } from "../ZeropsMateCard";
import { PlusIcon } from "lucide-react";
import { Fragment, useId, useRef, useState, type ReactElement, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { Menu, MenuItem, MenuItemText, MenuPopup, MenuTrigger } from "~/components/ui/menu";

import type { CanonicalEnvironmentRow as EnvironmentRow } from "@t3tools/client-runtime/zerops";
import type { EnvironmentSlotRow, FirstDeploy } from "@t3tools/client-runtime/zerops";
import { useNowMs } from "~/zerops/useNowMs";
import { comingKeyOf } from "~/zerops/projectsInventory";
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";

import { PageHeader } from "../../ui/page-header";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../../ui/dialog";
import { PRODUCTION_OUTSIDE_MATE } from "@t3tools/client-runtime/zerops";
import { ComingMateFace, matesOf, type FlowMateEntry } from "../projects/flowSteps";
import {
  mateChangeForReview,
  placeLines,
  type PlaceLine as PlaceLineData,
} from "../projects/projectCard.logic";
import { comingMateLine } from "../projects/projectsView.logic";
import type {
  ComingBirthRow,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "../projects/ZeropsProjectsFlow";
import { PageTrail, usePageTrail } from "../system";
import { nextReleaseTitle } from "../system/NextRelease.logic";
import { ComingMateCard, MateCards } from "../system/MateCard";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";
import { automatedMatesLine, firstReleaseWaiting, linesProductionFirst } from "./projectPage.logic";
import { Publishing } from "./Publishing";
import { BoardDoor } from "../projectAutomation/BoardDoor";
import { type OutsideControl } from "./OutsideProduction";
import { DRAFT_MODE_HASH, MERGING_TITLE } from "../projectMerging/projectMerging.logic";
import { spendProjectIds } from "../projects/projectSpend.logic";
import { ProjectCreditLine } from "../projects/ProjectCreditLine";
import { PAGE, PAGE_COLS, PAGE_MAIN, PAGE_SECTION } from "./pageLayout";
import { Text } from "~/components/ui/text";
import { SectionHeader } from "~/components/ui/section";

/** What the page reads beyond the overview's group: the project's environments and its release. */
export interface ProjectPageFacts {
  /** Its repositories, as a git place's delivery names them. */
  readonly repos: ZeropsProjectFlow["repos"];
  readonly environments: ReadonlyArray<EnvironmentRow>;
  readonly hasMatePreview: boolean;
  /** Its places: what exists, and a slot for each tier that does not (`environmentSlots`). */
  readonly slots: ReadonlyArray<EnvironmentSlotRow>;
  readonly release: ReleaseOffer;
  /** *Add stage* or *Put it live*, pressed on a missing tier. */
  readonly onAdd: (tier: EnvironmentRow["tier"]) => void;
  /** *Finish setup*, pressed on a half-made environment, by its project. */
  readonly onFinish: (id: string) => void;
  /** An environment of this application is being finished now. */
  readonly finishing: boolean;
  /** What a place says in place of its content while the grant withholds it; `null` while shown. */
  readonly withheldNotice?: ((projectId: string) => string | null) | undefined;
  /** Where a stage that runs nothing stands on its first deploy. */
  readonly firstDeployOf?: ((projectId: string) => FirstDeploy | undefined) | undefined;
  /** Reads that failed, each with its one retry. */
  readonly readFailures?: ReactNode;
  /** Read access asked from here, while the person reaches none of its stages and productions. */
  readonly accessAsks?: ReactNode;
  /**
   * HQ has told which environments the project has (`slots`); until then, or where it refuses to,
   * the places are the group's own lines, and nothing is offered as missing.
   */
  readonly declared: boolean;
  /** "Ask <Mate> to fix it" on a place that is not well, where the person has a Mate to ask. */
  readonly fixOf?: ((line: PlaceLineData) => PlaceFix | undefined) | undefined;
  /**
   * Saying its production is deployed outside Mate, changing its address or
   * taking it back (`useAppOutsideProduction`): who may, and the press. Absent outside an account.
   */
  readonly outside?: OutsideControl | undefined;
}

/** The one verb on a place that is not well: the person's Mate, asked with the problem written. */
export interface PlaceFix {
  readonly name: string;
  readonly onAsk: () => void;
}

/**
 * The project's automated Mates, as its Mates' section says them: what they do and what the
 * organization's automated Mates spent this month against what they may (`line`, while it has
 * some), the press that adds one (`onAdd`, where the reader may: *Add Mate*'s second item), and
 * what each spent, by its project (`spentOf`).
 */
export interface ProjectPageAutomated {
  readonly line?: ReactNode;
  readonly onAdd?: (() => void) | undefined;
  readonly spentOf: (projectId: string) => string | undefined;
}

/**
 * The automated Mates' line under the Mates' heading: what they do, by name, then what the
 * organization's automated Mates spent this month against what they may (`spend`, `spendLine`;
 * `null` while unread), then for an Owner or Admin the way to Settings › Automation (`settings`,
 * the link it renders as), where what they may spend, their model and its key are set. Adding one
 * is *Add Mate*'s.
 */
export function AutomatedMatesLine({
  names,
  spend,
  settings,
}: {
  readonly names: ReadonlyArray<string>;
  readonly spend: string | null;
  readonly settings?: ReactElement | undefined;
}) {
  return (
    <span data-zerops-surface="project-automated-line">
      {automatedMatesLine(names)}
      {/* Each dot goes with what follows it: a wrapped line never ends on one. */}
      {spend === null ? null : (
        <>
          {" "}
          <span className="whitespace-nowrap tabular-nums">· {spend}</span>
        </>
      )}
      {settings === undefined ? null : (
        <>
          {" "}
          <span className="whitespace-nowrap">
            · <InlineButton render={settings}>Automation settings</InlineButton>
          </span>
        </>
      )}
    </span>
  );
}

/** What is set up once, under the Mates, and what their *Manage* opens: each a dialog over the page. */
export interface ProjectPageSetup {
  /**
   * Its parts, each given its *Manage*: `access` (who has access, who can merge, the Access
   * section's parts), `code` (its repositories, a section of its own) and `spend`.
   */
  readonly sections: (open: { readonly access: () => void; readonly merging: () => void }) => {
    readonly access: ReactNode;
    readonly code: ReactNode;
    readonly spend: ReactNode;
  };
  /** Who has access where: opened from People, or by a place's link to its column. */
  readonly access: ReactNode;
  /**
   * How many of its tasks wait for the reader (`boardWaitingCount`), the header's
   * *Board* says; `undefined` until the Board is read.
   */
  readonly boardWaiting: number | undefined;
  /** Who can merge: opened from the Merging row. */
  readonly merging: ReactNode;
}

interface ProjectPageBodyProps<T> {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  /** Why the project takes no Mate now, known before the press. */
  readonly addMateWhy: string | null;
  /** The person only reads here: *Add a Mate* is not theirs to want, and is not drawn. */
  readonly addMateHidden?: boolean;
  readonly onAddMate: () => void;
  /** Its automated Mates, where it has some or the reader may add one. */
  readonly automated?: ProjectPageAutomated | undefined;
  readonly facts: ProjectPageFacts;
  readonly setup: ProjectPageSetup;
}

export function ProjectPageBody<T>({
  entry,
  props,
  addMateWhy,
  addMateHidden = false,
  onAddMate,
  automated,
  facts,
  setup,
}: ProjectPageBodyProps<T>) {
  const { group, flow } = entry;
  const firstRelease = firstReleaseWaiting(flow);
  const nowMs = useNowMs();
  const placeFacts = props.cardPlaces?.(entry);
  const lines = linesProductionFirst(placeLines({ flow, ...placeFacts, nowMs }));
  const trail = usePageTrail({ project: { groupId: group.groupId, name: group.name } });
  const hash = useRouterState({ select: (state) => state.location.hash });
  const [open, setOpen] = useState(() => ({ access: hash.startsWith("access-"), merging: false }));
  const modeLinked = hash === DRAFT_MODE_HASH;
  const navigate = useNavigate();
  const setUp = setup.sections({
    access: () => {
      setOpen((now) => ({ ...now, access: true }));
    },
    merging: () => {
      setOpen((now) => ({ ...now, merging: true }));
    },
  });
  return (
    <div className={PAGE} data-zerops-surface="project-page">
      <PageHeader
        actions={
          // *Add a Mate* is the Mates grid's last card: one door on the page.
          <>
            <BoardDoor count={setup.boardWaiting} groupId={group.groupId} place="page" />
            {props.renderGroupMenu(entry, { page: true })}
          </>
        }
        placeholder={entry.placeholder}
        tag={
          // Its state where it is not calm; a live project's places say theirs.
          flow.production.kind === "absent" ? (
            <ProjectState>
              {firstRelease === undefined ? "Not live yet" : nextReleaseTitle(firstRelease)}
            </ProjectState>
          ) : flow.production.kind === "outside" ? (
            <ProjectState>{PRODUCTION_OUTSIDE_MATE}</ProjectState>
          ) : undefined
        }
        title={group.name}
        trail={<PageTrail trail={trail} />}
      />
      <div className={PAGE_COLS}>
        <div className={PAGE_MAIN}>
          {facts.readFailures}
          {facts.accessAsks}
          <ProjectCreditLine projectIds={spendProjectIds(entry.flow)} />
          <Publishing entry={entry} facts={facts} lines={lines} props={props} />
          <ProjectMates
            addMateHidden={addMateHidden}
            addMateWhy={addMateWhy}
            automated={automated}
            entry={entry}
            onAddMate={onAddMate}
            props={props}
          />
          <section aria-labelledby="pp-access" className={PAGE_SECTION}>
            <SectionHeader id="pp-access" size="lead" title="Access" />
            <div className="grid min-w-0 gap-4">{setUp.access}</div>
          </section>
          {setUp.code}
          {setUp.spend}
        </div>
      </div>
      <SetupDialog
        label="Who has access"
        onClose={() => {
          setOpen((now) => ({ ...now, access: false }));
        }}
        open={open.access}
        wide
      >
        {setup.access}
      </SetupDialog>
      <SetupDialog
        focusAt={modeLinked ? DRAFT_MODE_HASH : undefined}
        label={MERGING_TITLE}
        onClose={() => {
          setOpen((now) => ({ ...now, merging: false }));
          if (modeLinked) void navigate({ hash: "", replace: true, hashScrollIntoView: false });
        }}
        open={open.merging || modeLinked}
      >
        {setup.merging}
      </SetupDialog>
    </div>
  );
}

/**
 * Every Mate of the project as a card in a grid (`MateCard`), each saying what the menu says of
 * it; what one waits on the person for is Waiting on you's, so its card stays quiet. An automated
 * Mate stands among them, marked, saying what it is on and what it spent this month; under the
 * heading, what they do and what they spent against what they may (`AutomatedMatesLine`). The
 * heading's *Add Mate* is the page's one door that adds one, either kind (`AddMateMenu`).
 */
function ProjectMates<T>({
  entry,
  props,
  addMateWhy,
  addMateHidden,
  onAddMate,
  automated,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  /** Why the project takes no Mate now, known before the press. */
  readonly addMateWhy: string | null;
  readonly addMateHidden: boolean;
  readonly onAddMate: () => void;
  readonly automated: ProjectPageAutomated | undefined;
}) {
  const mates = matesOf(entry);
  const setUps = props.setUpMate?.(entry) ?? [];
  const draw = (mate: FlowMateEntry<T>) =>
    mate.kind === "coming" ? (
      <ComingMate
        birth={props.renderComingBirth?.(mate.mate.projectId)}
        key={comingKeyOf(entry.group, mate.mate.projectId)}
        mate={mate}
      />
    ) : (
      <Fragment key={props.getKey(mate.item)}>
        {props.renderMate(mate.item, {
          layout: "page-card",
          parts: mate.mate.parts ?? [],
          // A change is offered for review only once the project's changes are read and known.
          review:
            entry.changesAwaiting || entry.changesUnknown !== undefined
              ? undefined
              : mateChangeForReview(entry.flow, mate.mate.projectId),
          spent: automated?.spentOf(mate.mate.projectId),
        })}
      </Fragment>
    );
  const empty = mates.length === 0 && setUps.length === 0;
  return (
    <section aria-labelledby="pp-mates" className={PAGE_SECTION} data-zerops-step="mates">
      <SectionHeader
        size="lead"
        action={
          <AddMateMenu
            addMate={addMateHidden ? undefined : { onAdd: onAddMate, why: addMateWhy }}
            onAddAutomated={automated?.onAdd}
          />
        }
        id="pp-mates"
        line={automated?.line}
        title="Project's Mates"
      />
      {empty ? (
        <Text variant="description">{NO_MATES_YET}</Text>
      ) : (
        <MateCards>
          {mates.map(draw)}
          {setUps.map((setUp) => (
            <ZeropsMateVerb
              disabled={setUp.disabled}
              key={setUp.key}
              label={setUp.label}
              onClick={setUp.onPress}
            />
          ))}
        </MateCards>
      )}
    </section>
  );
}

const NO_MATES_YET = "No Mates yet. Add one to start work here.";

/**
 * The Mates' heading's *Add Mate*: a menu of the two kinds the project may take — one that works
 * with the person in chat (`addMate`, standing off with `why` where the project takes none now),
 * and an automated one that takes tasks from the Board by itself (`onAddAutomated`, where the
 * reader may). Not drawn where the reader may add neither.
 */
function AddMateMenu({
  addMate,
  onAddAutomated,
}: {
  readonly addMate?: { readonly onAdd: () => void; readonly why: string | null } | undefined;
  readonly onAddAutomated?: (() => void) | undefined;
}) {
  const whyId = useId();
  if (addMate === undefined && onAddAutomated === undefined) return null;
  return (
    <Menu>
      <MenuTrigger render={<Button data-zerops-surface="add-mate" variant="secondary" />}>
        <PlusIcon aria-hidden="true" />
        Add Mate
      </MenuTrigger>
      <MenuPopup align="end" width="md">
        {addMate === undefined ? null : (
          <MenuItem
            aria-describedby={`${whyId}-chat`}
            disabled={addMate.why !== null}
            onClick={addMate.onAdd}
          >
            <MenuItemText
              description={addMate.why ?? "Works with you in chat."}
              descriptionId={`${whyId}-chat`}
              label={<span className="font-medium">Add Mate</span>}
            />
          </MenuItem>
        )}
        {onAddAutomated === undefined ? null : (
          <MenuItem
            aria-describedby={`${whyId}-automated`}
            data-zerops-surface="add-automated-mate"
            onClick={onAddAutomated}
          >
            <MenuItemText
              description="Picks up tasks on its own from the Board."
              descriptionId={`${whyId}-automated`}
              label={<span className="font-medium">Add automated Mate</span>}
            />
          </MenuItem>
        )}
      </MenuPopup>
    </Menu>
  );
}

/** A Mate being created: waking, named, how far its birth has got; its card opens the birth's page. */
function ComingMate<T>({
  mate,
  birth,
}: {
  readonly mate: Extract<FlowMateEntry<T>, { kind: "coming" }>;
  readonly birth: ComingBirthRow | undefined;
}) {
  return (
    <ComingMateCard
      face={<ComingMateFace coming={mate.coming} size={64} />}
      line={birth?.line ?? comingMateLine(mate.coming)}
      menu={birth?.menu}
      name={mate.mate.name}
      onOpen={birth?.onOpen}
      stopped={birth?.stopped ?? false}
    />
  );
}

/**
 * What a side row's *Manage* opens: a dialog over the page, named as its row is, whose content
 * scrolls inside it. `wide`: a table or a ledger; `flush`: what it holds runs to the dialog's
 * edges (a masthead's hairline, a ledger's rows).
 */
function SetupDialog({
  label,
  focusAt,
  open,
  onClose,
  wide = false,
  flush = false,
  children,
}: {
  readonly label: string;
  readonly focusAt?: string | undefined;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly wide?: boolean;
  readonly flush?: boolean;
  readonly children: ReactNode;
}) {
  // Focus lands on what the dialog holds, not on its first row: a row focused unasked says its
  // tooltip, and the arrow keys scroll what is focused.
  const body = useRef<HTMLDivElement>(null);
  return (
    <Dialog
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      open={open}
    >
      <DialogPopup
        className={wide ? "max-w-3xl" : "max-w-lg"}
        placement="center"
        initialFocus={
          focusAt === undefined
            ? body
            : () => body.current?.querySelector<HTMLElement>(`#${focusAt}`) ?? body.current
        }
      >
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
        </DialogHeader>
        {flush ? (
          // Flush, it runs to the dialog's edges under a hairline and scrolls by itself.
          <div
            className="min-h-0 overflow-y-auto rounded-b-sheet border-t border-border outline-none"
            data-flush=""
            data-sections="bare"
            ref={body}
            tabIndex={-1}
          >
            {children}
          </div>
        ) : (
          <DialogPanel>
            <div className="outline-none" data-sections="bare" ref={body} tabIndex={-1}>
              {children}
            </div>
          </DialogPanel>
        )}
      </DialogPopup>
    </Dialog>
  );
}

/** The project's state beside its title, where it is not calm: "Not live yet" on a hollow dot. */
function ProjectState({ children }: { readonly children: ReactNode }) {
  return (
    <Text className="whitespace-nowrap" variant="description" data-zerops-project-state="">
      <Badge dot hollow tone="neutral">
        {children}
      </Badge>
    </Text>
  );
}
