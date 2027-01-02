/**
 * A Mate's pages under its project, each on the one line pages under a project stand on (`PageTop`)
 * and made of cards of rows (`PageRows`): its own page (`?tab=mates&mate=<key>`) and the line of
 * every page below it. Pure, so the design flow draws them with fixtures.
 */
import {
  AgentsHelp,
  EntriesHelp,
  MatePageHelp,
  MateSettingsHelp,
  PersonaHelp,
  VaultHelp,
} from "~/components/zerops/project/projectHelp";
import type { MateCardState } from "@t3tools/client-runtime/data/mateCard";
import {
  KeyRoundIcon,
  LogInIcon,
  MessageCircleIcon,
  Settings2Icon,
  VenetianMaskIcon,
} from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { ClaudeAI } from "~/components/Icons";
import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { PageBody } from "~/components/ui/page";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import type { MateOperationWord } from "~/components/zerops/mateActions/mateMenu.logic";
import { PersonAvatar } from "~/components/zerops/primitives";

import { PageDoors, PageRow, PageRows, RowSeat } from "../pageRows";
import { PageTop } from "../PageTop";
import type { MateSubPage } from "../settingsNext.logic";
import type { MateVersionRow } from "./mateLead.logic";

/** A Mate's pages below its own, by the words their line says them in. */
export function mateSubPageTitle(sub: MateSubPage, name: string): string {
  switch (sub) {
    case "agents":
      return `${name}’s agents`;
    case "persona":
      return `${name}’s persona`;
    case "addresses":
      return `${name}’s addresses`;
    case "vault":
      return `${name}’s vault`;
    case "entries":
      return "Who came in";
    case "settings":
      return `${name}’s settings`;
  }
}

/** A press the page draws: its words, whether it can be pressed now, and what it runs. */
export interface MatePagePress {
  readonly label: string;
  readonly disabled?: boolean | undefined;
  readonly onSelect?: (() => void) | undefined;
}

/** The person whose Mate it is, where it is not the reader's: their picture beside its name. */
export interface MateOwner {
  readonly name: string;
  readonly picture?: string | null | undefined;
}

/** A door on the Mate's page: the page it opens and what is in it, where that is worth saying. */
export interface MateDoorEntry {
  readonly id: Exclude<MateSubPage, "addresses">;
  readonly what?: ReactNode;
}

const DOOR_ICONS = {
  agents: <ClaudeAI />,
  persona: <VenetianMaskIcon />,
  vault: <KeyRoundIcon />,
  entries: <LogInIcon />,
  settings: <Settings2Icon />,
} as const satisfies Record<MateDoorEntry["id"], ReactNode>;

const DOOR_NAMES = {
  agents: "Agents",
  persona: "Persona",
  vault: "Vault",
  entries: "Who came in",
  settings: "Settings",
} as const satisfies Record<MateDoorEntry["id"], string>;

/** What stands behind each, in the words its page says. */
const DOOR_HELP = {
  agents: <AgentsHelp />,
  persona: <PersonaHelp />,
  vault: <VaultHelp />,
  entries: <EntriesHelp />,
  settings: <MateSettingsHelp />,
} as const satisfies Record<MateDoorEntry["id"], ReactElement>;

export interface MatePageViewProps {
  readonly name: string;
  /** The way back: the project's page. */
  readonly back: ReactElement;
  /** Whose it is, where it is not the reader's own. */
  readonly owner?: MateOwner | undefined;
  /** Opens its conversation; none where the reader may not read it. */
  readonly openConversation?: (() => void) | undefined;
  /** What needs the person, each a row with its one fix (`MateNeeds`); first in the top card. */
  readonly needs?: ReactNode;
  /** "<Mate>’s work" (`MateWorkRow`). */
  readonly work: ReactNode;
  /** "<Mate>'s app" (`MateMainPreview form="row"`); none before it has a project. */
  readonly app?: ReactNode;
  /** What else it has, each a page of its own, Settings last. */
  readonly doors: ReadonlyArray<MateDoorEntry>;
  readonly open: (page: MateDoorEntry["id"]) => ReactElement;
  /** Its own project's services with their cost (`Section`), where the reader's role reads them. */
  readonly services?: ReactNode;
  readonly dialogs?: ReactNode;
}

/**
 * A Mate's own page: its name with its owner's picture where it is a colleague's, and Conversation;
 * then one card, what needs the person first, its work, its app; then its doors (`PageDoors`, five
 * to a line, so a colleague's fewer keep their size); then its services.
 */
export function MatePageView(props: MatePageViewProps) {
  return (
    <PageBody data-mate-page="">
      <PageTop
        back={props.back}
        by={
          props.owner === undefined ? undefined : (
            <PersonAvatar name={props.owner.name} picture={props.owner.picture} size={24} />
          )
        }
        help={<MatePageHelp />}
        name={props.name}
        press={
          props.openConversation === undefined ? undefined : (
            <Button onClick={props.openConversation} size="sm" variant="secondary">
              <MessageCircleIcon aria-hidden="true" />
              Conversation
            </Button>
          )
        }
      />
      <PageRows data-mate-top="">
        {props.needs}
        {props.work}
        {props.app}
      </PageRows>
      <PageDoors
        columns={5}
        data-mate-doors=""
        doors={props.doors.map((door) => ({
          id: door.id,
          help: DOOR_HELP[door.id],
          icon: DOOR_ICONS[door.id],
          link: props.open(door.id),
          title: DOOR_NAMES[door.id],
          what: door.what,
        }))}
      />
      {props.services}
      {props.dialogs}
    </PageBody>
  );
}

/** What needs the person on a Mate's page, each with its one fix. */
export interface MateNeedsProps {
  /** Its one state, cause and fix (`mateCardState`). */
  readonly state: Pick<MateCardState, "cause" | "fix">;
  /** The fix the reader may press, beside its cause; none where only another may. */
  readonly fix: MatePagePress | undefined;
  /** Who may fix it, where the reader may not. */
  readonly fixedBy: string | undefined;
  /**
   * Its stopped or failed operation (`mateOperationPresses`): why, with HQ's offered End and
   * Continue, or Hand over again; it takes the place of its cause and fix.
   */
  readonly operation?:
    | {
        readonly cause: string;
        readonly presses: ReadonlyArray<
          MatePagePress & { readonly id: string; readonly word: MateOperationWord }
        >;
      }
    | undefined;
  /** A press that refused, in its own words. */
  readonly trouble?: string | null | undefined;
  /** Its access to Stage and Production where it lacks it (`ObserveNotice`): a row. */
  readonly access?: ReactNode;
  /** A newer version or an update that failed (`MateVersion`); nothing while it is current. */
  readonly version?: ReactNode;
}

/** The top card's first rows: why it cannot work, an operation that stopped, a refusal, access, an update. */
export function MateNeeds({
  state,
  fix,
  fixedBy,
  operation,
  trouble,
  access,
  version,
}: MateNeedsProps) {
  const stopped = state.fix?.verb === "start";
  return (
    <>
      {operation !== undefined ? (
        <PageRow
          fix={
            <span className="flex gap-1.5">
              {operation.presses.map((press) => (
                <Button
                  aria-label={press.label}
                  disabled={press.disabled}
                  key={press.id}
                  onClick={press.onSelect}
                  size="sm"
                  variant={press.word === "End" ? "secondary" : "primary"}
                >
                  {press.word}
                </Button>
              ))}
            </span>
          }
          lead={
            <RowSeat>
              <Dot tone="danger" />
            </RowSeat>
          }
          title={<span className="text-status-failed-text">{operation.cause}</span>}
        />
      ) : state.cause === undefined ? null : (
        <PageRow
          fix={
            fix === undefined ? undefined : (
              <Button disabled={fix.disabled} onClick={fix.onSelect} size="sm" variant="primary">
                {fix.label}
              </Button>
            )
          }
          lead={
            <RowSeat>{stopped ? <Dot hollow tone="neutral" /> : <Dot tone="danger" />}</RowSeat>
          }
          line={fixedBy}
          title={
            stopped ? state.cause : <span className="text-status-failed-text">{state.cause}</span>
          }
        />
      )}
      {trouble ? (
        <PageRow
          lead={
            <RowSeat>
              <Dot tone="danger" />
            </RowSeat>
          }
          title={<span className="text-status-failed-text">{trouble}</span>}
        />
      ) : null}
      {access}
      {version}
    </>
  );
}

const UPDATE_LABELS = {
  check: "Check for updates",
  update: "Update…",
  "update-anyway": "Update anyway…",
  "retry-check": "Try again",
  "retry-update": "Try again",
} as const;

const LINE_INK = {
  muted: "text-muted-foreground",
  update: "text-update-role",
  failed: "text-status-failed-text",
} as const;

/** Whether its version asks something of the person: a newer one, or an update that failed. */
export function versionNeedsYou(version: MateVersionRow): boolean {
  return (
    (version.press !== undefined && version.press !== "check" && version.press !== "retry-check") ||
    version.tone === "failed"
  );
}

/**
 * The Mate's version and its update: one row that keeps its height in every state. Its press is
 * the dark one where it is the page's one fix.
 */
export function MateVersion({
  version,
  primary,
  onCheck,
  onUpdate,
  onOpenHeld,
  lead,
}: {
  readonly version: MateVersionRow;
  readonly primary: boolean;
  readonly onCheck?: (() => void) | undefined;
  readonly onUpdate?: (() => void) | undefined;
  /** Opens the conversation the Mate's update waits on; none where the reader may not read it. */
  readonly onOpenHeld?: ((conversationId: string) => void) | undefined;
  readonly lead?: ReactNode;
}) {
  const { press, opens } = version;
  return (
    <PageRow
      end={
        press === undefined ? undefined : (
          <Button
            data-mate-update-press=""
            disabled={version.disabled || version.busy}
            onClick={press === "check" || press === "retry-check" ? onCheck : onUpdate}
            size="sm"
            variant={primary && !version.busy && !version.disabled ? "primary" : "secondary"}
          >
            {version.busy ? <Spinner className="size-3.5" /> : null}
            {UPDATE_LABELS[press]}
          </Button>
        )
      }
      lead={
        lead ?? (
          <RowSeat>
            <Dot tone={version.tone === "failed" ? "danger" : "warning"} />
          </RowSeat>
        )
      }
      line={
        version.line === undefined ? undefined : (
          <span
            aria-live="polite"
            className={version.tone === undefined ? undefined : LINE_INK[version.tone]}
          >
            {version.line}
            {opens === undefined || onOpenHeld === undefined ? null : (
              <Button
                className="ms-1"
                data-mate-update-open=""
                onClick={() => onOpenHeld(opens)}
                size="2xs"
                variant="link"
              >
                Open it
              </Button>
            )}
          </span>
        )
      }
      title={version.title}
    />
  );
}

/** The page while the Mate is read: its line's place, and its first card's. */
export function MatePageLoading({ back }: { readonly back: ReactElement }) {
  return (
    <PageBody aria-busy="true">
      <PageTop back={back} name={undefined} press={<Skeleton className="h-7 w-32" />} />
      <Loading count={2} label="Reading the Mate" shape="rows" />
    </PageBody>
  );
}

/** A Mate the page cannot show: gone, closed to the reader, or its list unread. */
export function MatePageUnavailable({
  back,
  title,
  line,
  cause,
}: {
  readonly back: ReactElement;
  readonly title: string;
  readonly line?: string | undefined;
  readonly cause?: string | undefined;
}) {
  return (
    <PageBody>
      <PageTop back={back} name={title} />
      {line === undefined ? null : <Text variant="description">{line}</Text>}
      {cause === undefined ? null : <Failure cause={cause} size="line" />}
    </PageBody>
  );
}

/** Words a page keeps for a part it cannot read. */
export function MatePageNotRead() {
  return <Text variant="meta">Not read</Text>;
}
