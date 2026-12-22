/**
 * Every page of the side panel, in one table: each place and each visit is one component with one
 * small input (`PanelPageInput`): the conversation, its Mate, the version heading the panel and
 * what the person may do. What only the conversation on screen holds (its composer, its shells,
 * its subagents) a page reads from `usePanelConversation`. No page reads which page is open or
 * draws a head: the frame names it, and its insides are built from `PanelPageParts`.
 */
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import type { CheckoutLease } from "@t3tools/client-runtime/zerops";
import type { ComposerThreadTarget } from "~/composerDraftStore";
import { AHEAD_TITLES, useLineNote } from "~/zerops/useChangeCopyAhead";
import type { HqChangeRepo } from "@t3tools/shared/hqChanges";
import type { MateReach } from "@t3tools/shared/mateReach";
import { useNavigate } from "@tanstack/react-router";
import {
  DatabaseIcon,
  FileDiffIcon,
  FilesIcon,
  GlobeIcon,
  LockIcon,
  TerminalSquareIcon,
} from "lucide-react";
import {
  createContext,
  Suspense,
  use,
  useEffect,
  useRef,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from "react";

import { Button } from "~/components/ui/button";
import { Loading } from "~/components/ui/loading";
import { MateFaceAsMark } from "~/components/zerops/primitives";
import { PanelBrowser } from "~/components/zerops/mateBrowser/PanelBrowser";
import { useRightPanelStore, type PanelTerminals } from "~/rightPanelStore";
import { useComposerHandleContext } from "~/composerHandleContext";
import { useChangeReviewRead } from "~/zerops/useChangeSheet";

import {
  AgentsPanel,
  CrewPanel,
  ExpressPanel,
  FilePreviewPanel,
  MatePersonaPanel,
  MateServicesTab,
  McpPanel,
  VaultPanelContainer,
  LazyChangeReview,
  ZeropsDataPanel,
  ZeropsMacSurface,
  ZeropsProjectsPage,
} from "../ConversationLazyPanels";
import { PersistentThreadTerminalPanel, ShellOpening } from "../PersistentThreadTerminals";
import { panelDraws } from "../zerops/panelDoors.logic";
import { MERGED_CHANGES_WORDS, MergedChanges } from "./MergedChanges";
import { PanelEmpty, PanelReading } from "./PanelPageParts";
import {
  subjectSite,
  type PanelPlace,
  type PanelSubject,
  type PanelVisit,
  type PanelVersions,
} from "./sidePanel.logic";

/** The Mate whose panel it is. */
export interface PanelMate {
  /** Its name while it is known. */
  readonly name: string | undefined;
  /** Its own Zerops project: what tells its merged app from another Mate's. */
  readonly projectId: string | undefined;
  /** Its application, whose changes and versions the panel shows. */
  readonly groupId: string | undefined;
}

/** What a page is handed. */
export interface PanelPageInput {
  readonly threadRef: ScopedThreadRef;
  readonly mate: PanelMate;
  /** The version heading the panel; `null` while it is read, or for a panel with no app. */
  readonly subject: PanelSubject | null;
  /** Every version the panel can be about (`panelVersions`): the Mate's open Drafts first. */
  readonly versions: PanelVersions;
  /** What the person may do here: the Mate's doors for them, and whether they write in its chat. */
  readonly may: MateReach & { readonly write: boolean };
}

type Props<Component> = Component extends ComponentType<infer P> ? P : never;

/**
 * What only the conversation on screen holds, for the pages built on it. Each is the page's own
 * input as the conversation hands it over; `null` where the conversation has none (no workspace).
 */
export interface PanelConversation {
  readonly app: {
    readonly addresses: ComponentProps<typeof PanelBrowser>["addresses"];
    readonly read: ComponentProps<typeof PanelBrowser>["read"];
    readonly from: ComponentProps<typeof PanelBrowser>["from"];
    /** The page the person opened, kept for the conversation; none before one. */
    readonly site:
      | { readonly url: string; readonly copy?: { readonly number: number } }
      | undefined;
    readonly chosenSite: boolean;
  };
  /**
   * What Changes reads of the conversation: its composer, where a note on a line goes, and its code
   * folder and leases on the Mate's computer, whose work HQ does not hold yet; none for a
   * conversation that cannot write, or holds no code.
   */
  readonly changes: {
    readonly composerDraftTarget: ComposerThreadTarget | null;
    readonly copy: {
      readonly environmentId: EnvironmentId;
      readonly cwd: string;
      readonly leases: ReadonlyArray<CheckoutLease>;
    } | null;
  };
  readonly files:
    | (Omit<Props<typeof FilePreviewPanel>, "relativePath" | "revealLine" | "revealRequestId"> & {
        readonly file:
          | {
              readonly relativePath: string;
              readonly revealLine: number | null;
              readonly revealRequestId: number;
            }
          | undefined;
      })
    | null;
  readonly data: Omit<Props<typeof ZeropsDataPanel>, "service" | "threadRef"> & {
    readonly service: string | undefined;
  };
  readonly terminal: Omit<
    Props<typeof PersistentThreadTerminalPanel>,
    "visible" | "threadRef" | "terminals"
  > & { readonly terminals: PanelTerminals | undefined };
  readonly subagents: Props<typeof AgentsPanel>;
  readonly crew: Pick<Props<typeof CrewPanel>, "arrivalOffer" | "onSignIn">;
  readonly tools: Omit<
    Props<typeof McpPanel>,
    "environmentId" | "mateName" | "presentation" | "writable"
  >;
  readonly express: Props<typeof ExpressPanel> | null;
}

const PanelConversationContext = createContext<PanelConversation | null>(null);

export function PanelConversationProvider({
  value,
  children,
}: {
  readonly value: PanelConversation;
  readonly children: ReactNode;
}) {
  return <PanelConversationContext value={value}>{children}</PanelConversationContext>;
}

/** The conversation's own handles; a page outside one (a design harness) is handed none. */
export function usePanelConversation(): PanelConversation | null {
  return use(PanelConversationContext);
}

/** What a page waits behind while its code loads. */
function PageLoading({ children }: { readonly children: ReactNode }) {
  return <Suspense fallback={<Loading label="The page" shape="room" />}>{children}</Suspense>;
}

/** A place whose page opens to the person the Mate works for, said where it stands. */
function NotYours({ mark, mate }: { readonly mark: ReactNode; readonly mate: PanelMate }) {
  return (
    <PanelEmpty
      mark={mark}
      title={`Only the person ${mate.name ?? "this Mate"} works for opens this`}
    >
      You can read along in the chat and open its app.
    </PanelEmpty>
  );
}

/** What the App says while nothing of the version heading the panel runs at an address. */
export function AppNothingRuns({
  subject,
  mate,
}: {
  readonly subject: PanelSubject;
  readonly mate: PanelMate;
}) {
  return subject.kind === "main" ? (
    <PanelEmpty mark={<GlobeIcon />} title="Nothing merged yet">
      It runs here once a Draft is merged.
    </PanelEmpty>
  ) : (
    <PanelEmpty mark={<GlobeIcon />} title="Nothing runs yet">
      {`${mate.name ?? "The Mate"} opens it once the first version works.`}
    </PanelEmpty>
  );
}

/** Terminal with every shell closed: one press opens a new one. */
export function NoShellOpen({
  mate,
  onOpen,
}: {
  readonly mate: PanelMate;
  readonly onOpen: () => void;
}) {
  return (
    <PanelEmpty
      action={
        <Button onClick={onOpen} size="sm" variant="secondary">
          Open a shell
        </Button>
      }
      mark={<TerminalSquareIcon />}
      title="No shell open"
    >
      {`It runs on ${mate.name ?? "the Mate"}'s computer.`}
    </PanelEmpty>
  );
}

/** The version shown: its page in the browser, or what it says while nothing of it runs. */
function AppPlace({ threadRef, mate, subject }: PanelPageInput) {
  const conversation = usePanelConversation();
  if (conversation === null || mate.projectId === undefined)
    return (
      <PanelEmpty mark={<GlobeIcon />} title="Your app shows up here">
        {`It opens as soon as ${mate.name ?? "the Mate"} has something running.`}
      </PanelEmpty>
    );
  const { addresses, read, from, site, chosenSite } = conversation.app;
  if (subject === null) return <PanelReading label="Which version to show" shape="room" />;
  const page = subjectSite({
    subject,
    site,
    chosen: chosenSite ? { kind: "site" } : undefined,
    addresses,
    mate: mate.projectId,
  });
  if (page === undefined) {
    if (read === "reading") return <PanelReading label="The app's addresses" shape="room" />;
    return <AppNothingRuns mate={mate} subject={subject} />;
  }
  return (
    <PanelBrowser
      addresses={addresses}
      from={from}
      groupId={mate.groupId}
      page={site !== undefined && site.url === page.url ? site : page}
      read={read}
      threadRef={threadRef}
    />
  );
}

/**
 * What changed in the version, read from HQ so it opens while the Mate is stopped: a Draft's own
 * change, as its sheet shows it; for the merged app (and Stage), what it holds beyond Production.
 * Work the Mate has not pushed is not in it.
 */
/** Where a note on lines no Draft holds yet goes in the message. */
const COPY_NOTES = { id: "copy", title: AHEAD_TITLES.none } as const;

function ChangesPlace({ threadRef, mate, subject, versions }: PanelPageInput) {
  const changes = usePanelConversation()?.changes;
  const onLineNote = useLineNote(changes?.composerDraftTarget ?? null, COPY_NOTES);
  if (subject?.kind === "draft" && mate.groupId !== undefined)
    return (
      <PageLoading>
        {/* The Draft's sheet as the panel's page: the panel's head names it. */}
        <LazyChangeReview
          conversation={changes}
          frame="panel"
          key={subject.number}
          target={{ kind: "change", groupId: mate.groupId, number: subject.number }}
          titleId={undefined}
        />
      </PageLoading>
    );
  // The merged app, and Stage, which runs what is merged: what is merged and not out yet, then
  // what Production's release brought; first what the Mate's copy holds that no Draft does.
  const newest = versions.subjects.find((each) => each.kind === "draft");
  if (mate.groupId !== undefined)
    return (
      <MergedChanges
        copy={changes?.copy ?? null}
        groupId={mate.groupId}
        newestDraft={newest?.kind === "draft" ? newest.number : undefined}
        onLineNote={onLineNote}
        onOpenDraft={(number) =>
          useRightPanelStore.getState().choose(threadRef, { kind: "draft", number })
        }
      />
    );
  return (
    <PanelEmpty mark={<FileDiffIcon />} title={MERGED_CHANGES_WORDS.nothing}>
      {MERGED_CHANGES_WORDS.nothingLine}
    </PanelEmpty>
  );
}

/** Where HQ keeps a version's saved files: the Git page at a Draft's head, or the app's code. */
function useSavedFiles(groupId: string | undefined, draft: HqChangeRepo | undefined) {
  const navigate = useNavigate();
  if (groupId === undefined) return undefined;
  return () =>
    void navigate({
      to: "/git",
      search:
        draft === undefined || draft.head === null
          ? { appId: groupId }
          : { appId: groupId, repo: draft.repo, rev: draft.head, view: "code" },
    });
}

/**
 * The files of the Mate's copy, with what the Draft heading the panel changed marked: its change's
 * own file list, the one the Changes count reads. A Mate holding no copy says so and opens the
 * files HQ keeps for the version.
 */
function FilesPage({
  mate,
  subject,
  changes,
  saved,
}: {
  readonly mate: PanelMate;
  readonly subject: PanelSubject | null;
  readonly changes: NonNullable<ComponentProps<typeof FilePreviewPanel>["changes"]> | null;
  readonly saved: (() => void) | undefined;
}) {
  const files = usePanelConversation()?.files ?? null;
  const name = mate.name ?? "the Mate";
  if (files === null)
    return (
      <PanelEmpty
        action={
          saved === undefined ? undefined : (
            <Button onClick={saved} size="sm" variant="secondary">
              Open the saved files
            </Button>
          )
        }
        mark={<FilesIcon />}
        title={`No files on ${name}'s computer`}
      >
        {saved === undefined
          ? `Everything ${name} writes shows up here.`
          : subject?.kind === "draft"
            ? `HQ keeps what #${String(subject.number)} saved.`
            : "HQ keeps the merged code."}
      </PanelEmpty>
    );
  const { file, ...panel } = files;
  return (
    <PageLoading>
      <FilePreviewPanel
        {...panel}
        changes={changes}
        empty={
          <PanelEmpty mark={<FilesIcon />} title="No files yet">
            {`Everything ${name} writes shows up here.`}
          </PanelEmpty>
        }
        key={`${panel.environmentId}:${panel.cwd}`}
        relativePath={file?.relativePath ?? null}
        revealLine={file?.revealLine ?? null}
        revealRequestId={file?.revealRequestId ?? 0}
      />
    </PageLoading>
  );
}

/** A Draft's files: its change's own list and its saved head, as HQ recorded them. */
function DraftFiles({
  threadRef,
  mate,
  subject,
  groupId,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly mate: PanelMate;
  readonly subject: Extract<PanelSubject, { kind: "draft" }>;
  readonly groupId: string;
}) {
  const { read } = useChangeReviewRead({ appId: groupId, number: subject.number });
  const detail = read.kind === "read" ? read.detail : null;
  const files = detail?.review.files ?? null;
  const saved = useSavedFiles(
    groupId,
    detail?.change.repos.find((repo) => repo.head !== null),
  );
  return (
    <FilesPage
      changes={
        files === null
          ? null
          : {
              number: subject.number,
              files,
              onOpenChanges: () => useRightPanelStore.getState().openPlace(threadRef, "changes"),
            }
      }
      mate={mate}
      saved={saved}
      subject={subject}
    />
  );
}

function MergedFiles({
  mate,
  subject,
}: {
  readonly mate: PanelMate;
  readonly subject: PanelSubject | null;
}) {
  const saved = useSavedFiles(mate.groupId, undefined);
  return <FilesPage changes={null} mate={mate} saved={saved} subject={subject} />;
}

function FilesPlace({ threadRef, mate, subject, may }: PanelPageInput) {
  if (!may.work) return <NotYours mark={<FilesIcon />} mate={mate} />;
  return subject?.kind === "draft" && mate.groupId !== undefined ? (
    <DraftFiles
      groupId={mate.groupId}
      key={subject.number}
      mate={mate}
      subject={subject}
      threadRef={threadRef}
    />
  ) : (
    <MergedFiles mate={mate} subject={subject} />
  );
}

/** The ask for a database, written into the composer for the person to send or change. */
const DATABASE_ASK = "Add a database to the app.";

function DataPlace({ threadRef, mate, may }: PanelPageInput) {
  const data = usePanelConversation()?.data;
  const composer = useComposerHandleContext();
  if (!may.work) return <NotYours mark={<DatabaseIcon />} mate={mate} />;
  if (data === undefined) return <PanelReading label="The database" />;
  const { service, ...panel } = data;
  // Written, never sent: the person reads it in the composer and sends it.
  const ask =
    !may.write || composer === null
      ? undefined
      : () => {
          if (composer.current?.insertTextAtEnd(DATABASE_ASK, { ensureLeadingBoundary: true }))
            composer.current.focusAtEnd();
        };
  return (
    <PageLoading>
      <ZeropsDataPanel
        {...panel}
        key={`${threadRef.environmentId}:${service ?? ""}`}
        mateName={mate.name}
        onAskForDatabase={ask}
        service={service}
        threadRef={threadRef}
        whose={mate.name === undefined ? undefined : `${mate.name}'s database`}
      />
    </PageLoading>
  );
}

/**
 * The shells on the Mate's computer. A place with none starts one, once, as it opens, and stands at
 * once with its bar while it does; with every shell closed by the person it offers a new one.
 */
function TerminalPlace({ threadRef, mate, may }: PanelPageInput) {
  const terminal = usePanelConversation()?.terminal;
  const started = useRef(false);
  const terminals = terminal?.terminals;
  const start = terminal?.onNewTerminal;
  useEffect(() => {
    if (!may.work || terminals !== undefined || start === undefined || started.current) return;
    started.current = true;
    start();
  }, [may.work, start, terminals]);
  if (!may.work) return <NotYours mark={<TerminalSquareIcon />} mate={mate} />;
  const whose = mate.name === undefined ? undefined : `${mate.name}'s computer`;
  if (terminal === undefined) return <ShellOpening whose={whose} />;
  if (terminals === undefined)
    return started.current ? (
      <NoShellOpen mate={mate} onOpen={terminal.onNewTerminal} />
    ) : (
      <ShellOpening whose={whose} />
    );
  const { terminals: _terminals, ...panel } = terminal;
  return (
    <Suspense fallback={<ShellOpening whose={whose} />}>
      <PersistentThreadTerminalPanel
        {...panel}
        terminals={terminals}
        threadRef={threadRef}
        visible
        whose={whose}
      />
    </Suspense>
  );
}

/** The organization's projects side by side: a Chief's own place. */
function OverviewPlace() {
  return (
    <div className="h-full min-h-0 overflow-y-auto">
      {/* Its cards' Mates wear their own faces, not the Chief's mark. */}
      <MateFaceAsMark.Provider value={false}>
        <PageLoading>
          <ZeropsProjectsPage inPanel />
        </PageLoading>
      </MateFaceAsMark.Provider>
    </div>
  );
}

function VaultVisit({ threadRef }: PanelPageInput) {
  // One Mate's vault: another Mate's draws afresh, nothing open or half-typed carried over.
  return (
    <PageLoading>
      <VaultPanelContainer environmentId={threadRef.environmentId} key={threadRef.environmentId} />
    </PageLoading>
  );
}

function ToolsVisit({ threadRef, mate, may }: PanelPageInput) {
  const tools = usePanelConversation()?.tools;
  if (tools === undefined) return <PanelReading label="The tools" />;
  return (
    <PageLoading>
      <McpPanel
        {...tools}
        environmentId={threadRef.environmentId}
        key={`${threadRef.environmentId}:${threadRef.threadId}`}
        mateName={mate.name}
        presentation={{ kind: "panel" }}
        writable={may.write}
      />
    </PageLoading>
  );
}

function PersonaVisit({ threadRef, mate, may }: PanelPageInput) {
  // Choosing and writing it are its operator's (`mateReach`): anyone else reads it.
  return (
    <PageLoading>
      <MatePersonaPanel
        environmentId={threadRef.environmentId}
        key={threadRef.environmentId}
        mate={mate.name ?? null}
        presentation="panel"
        writable={may.operate}
      />
    </PageLoading>
  );
}

function CrewVisit({ threadRef }: PanelPageInput) {
  const crew = usePanelConversation()?.crew;
  if (crew === undefined) return <PanelReading label="The crew" />;
  // One Mate's crew: another Mate's draws afresh, its sheets and drafts closed.
  return (
    <PageLoading>
      <CrewPanel {...crew} key={threadRef.environmentId} threadRef={threadRef} />
    </PageLoading>
  );
}

function ServicesVisit({ threadRef }: PanelPageInput) {
  return (
    <PageLoading>
      <MateServicesTab environmentId={threadRef.environmentId} key={threadRef.environmentId} />
    </PageLoading>
  );
}

function MacVisit({ threadRef }: PanelPageInput) {
  return (
    <PageLoading>
      <ZeropsMacSurface threadRef={threadRef} />
    </PageLoading>
  );
}

function ExpressVisit() {
  const express = usePanelConversation()?.express ?? null;
  if (express === null)
    return (
      <PanelEmpty mark={<LockIcon />} title="Adobe Express isn't set up here">
        This build has no key for it.
      </PanelEmpty>
    );
  return (
    <PageLoading>
      <ExpressPanel {...express} />
    </PageLoading>
  );
}

function SubagentsVisit({ threadRef }: PanelPageInput) {
  const subagents = usePanelConversation()?.subagents;
  if (subagents === undefined) return <PanelReading label="The subagents" />;
  return (
    <PageLoading>
      <AgentsPanel {...subagents} key={`${threadRef.environmentId}:${threadRef.threadId}`} />
    </PageLoading>
  );
}

/** The one table: every place and visit, by its id. */
export const PANEL_PAGES = {
  app: AppPlace,
  changes: ChangesPlace,
  files: FilesPlace,
  data: DataPlace,
  terminal: TerminalPlace,
  overview: OverviewPlace,
  vault: VaultVisit,
  tools: ToolsVisit,
  persona: PersonaVisit,
  crew: CrewVisit,
  services: ServicesVisit,
  mac: MacVisit,
  express: ExpressVisit,
  subagents: SubagentsVisit,
} as const satisfies Record<PanelPlace | PanelVisit, ComponentType<PanelPageInput>>;

/** Whether the panel draws a visit for the person (`panelDraws`): one it does not is never opened. */
export const visitDrawn = (visit: PanelVisit, may: MateReach): boolean =>
  panelDraws({ kind: visit }, may);
