import { countWords } from "@t3tools/shared/listWords";
import type { MateCardState } from "@t3tools/client-runtime/data/mateCard";
import { ChevronRightIcon, EllipsisIcon } from "lucide-react";
import { Fragment, type ReactElement, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Menu, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { MenuItemWithWhy } from "~/components/zerops/MenuItemWithWhy";
import { MoneyRow } from "~/components/ui/money";
import { PageBody } from "~/components/ui/page";
import { PageHeader } from "~/components/ui/page-header";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";
import { StatePill } from "~/components/ui/status-mark";
import { Text } from "~/components/ui/text";
import { MateAutomatedMark } from "~/components/zerops/MateAutomatedMark";
import type { MateOperationWord } from "~/components/zerops/mateActions/mateMenu.logic";
import { MateFace } from "~/components/zerops/primitives/MateFace";

import type { MateSubPage } from "../settingsNext.logic";
import type { MateVersionRow } from "./mateLead.logic";
import type { MatePageMenuGroup } from "./mates.logic";
import type { MateFaceReading } from "./MatesView";

/** A Mate's pages below its own, as their rows and trails name them. */
export const MATE_SUB_PAGE_TITLES = {
  persona: "Persona",
  agents: "Agents",
  addresses: "Addresses",
  vault: "Vault",
  entries: "Who came in",
  settings: "Settings",
} as const satisfies Record<MateSubPage, string>;

/** A press the page draws: its words, whether it can be pressed now, and what it runs. */
interface MatePagePress {
  readonly label: string;
  readonly disabled?: boolean | undefined;
  readonly onSelect?: (() => void) | undefined;
}

/** How the Mate works, as its own server says it: each row opens its page. */
export interface MateHowItWorksAnswers {
  /** Its persona's name; `null` for none; unread while undefined. */
  readonly persona: string | null | undefined;
  /** The tools its person added; unread while undefined. */
  readonly tools: ReadonlyArray<string> | "failed" | undefined;
  /** Its Vault's count, where the reader's Zerops role reads its project; a stand-in while unknown. */
  readonly vault: ReactNode | undefined;
  /** Whether this tab reaches the Mate: Persona and Tools are its own server's, drawn where it is. */
  readonly connected: boolean;
  readonly open: (page: MateSubPage) => ReactElement;
  /** The control that picks what it asks before it does, for who may write to it; saved as picked. */
  readonly access?: ReactNode;
  /** Why the last pick of it did not reach every chat, in words. */
  readonly accessRefusal?: string | null;
  /** The control that picks its voice, for the person who can call it; saved as picked. */
  readonly voice?: ReactNode;
}

/** What the Mate costs and the version it runs: the page's last, quiet group. */
interface MateCostAndVersion {
  /** Its project's last 30 days, where billing reads it. */
  readonly costCents: number | undefined;
  readonly version: MateVersionRow;
  /** The version's press is the page's primary: nothing above it carries one. */
  readonly primary: boolean;
  readonly onCheck?: (() => void) | undefined;
  readonly onUpdate?: (() => void) | undefined;
  /** Opens the conversation the Mate's update waits on; none where the reader may not read it. */
  readonly onOpenHeld?: ((conversationId: string) => void) | undefined;
}

export interface MatePageViewProps {
  readonly name: string;
  readonly face: MateFaceReading;
  readonly automated: boolean;
  /** Its one state, cause and fix (`mateCardState`). */
  readonly state: MateCardState;
  /** Whose it is (`mateCards`); none for the reader's own or where HQ has not said. */
  readonly whose: string | undefined;
  /** The reader reads its conversation and may not write in it. */
  readonly readsConversation: boolean;
  readonly openConversation: (() => void) | undefined;
  /** The fix the reader may press, beside its cause; none where only another may. */
  readonly fix: MatePagePress | undefined;
  /** Who may fix it, where the reader may not. */
  readonly fixedBy: string | undefined;
  /** Its ⋯ menu's groups (`matePageMenu`); none draws no ⋯. */
  readonly menu: ReadonlyArray<MatePageMenuGroup<MatePagePress & { readonly id: string }>>;
  /**
   * Its stopped or failed operation (`mateOperationPresses`): why, with HQ's offered End and
   * Continue, or Hand over again, beside it in the alert; it takes the alert's place of its cause
   * and fix.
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
  /**
   * Its access to Stage and Production where it has none and the reader may give it
   * (`ObserveNotice`): drawn with what else needs the person, and nothing otherwise.
   */
  readonly access?: ReactNode;
  /** Its main preview (`MateMainPreview`), its section; none before it has a project. */
  readonly mainPreview?: ReactNode;
  readonly agents?: ReactNode;
  /** Persona, Tools and Vault (`MateHowItWorks`). */
  readonly howItWorks?: ReactNode;
  /**
   * Its own Zerops project's services and their cost (`MateServiceList`), where the reader's role
   * reads them; with them, the page's last group says the version alone.
   */
  readonly services?: ReactNode;
  /** Who may ask it (`MateAsksSetting`): after How it works, what it lets other Mates do. */
  readonly asks?: ReactNode;
  readonly entries?: ReactNode;
  /** How changes move, folded shut under Advanced (`FollowSettingsFold`), last. */
  readonly follow?: ReactNode;
  readonly costAndVersion: MateCostAndVersion;
  readonly dialogs?: ReactNode;
}

/**
 * A Mate's own page (`?tab=mates&mate=<key>`) over its answers, in the order a person comes for
 * them: its head with Open conversation and ⋯; what needs the person, each with its one fix (why it
 * cannot work, a press that refused, access it lacks), 32 px under the head they explain; its main
 * preview; Agents; How it works; last what it costs and the version it runs. Pure, so the design
 * flow draws it with fixtures.
 */
export function MatePageView(props: MatePageViewProps) {
  const { state, fix, costAndVersion } = props;
  const { costCents } = costAndVersion;
  // The services' head says the cost where they are drawn.
  const cost =
    costCents === undefined || props.services !== undefined ? undefined : (
      <>
        <MoneyRow usd={costCents / 100} /> last 30 days
      </>
    );
  const whose = [props.whose, props.readsConversation ? "you can read its conversation" : undefined]
    .filter((part) => part !== undefined)
    .join(" · ");
  return (
    <PageBody data-mate-page="">
      <div className="flex min-w-0 flex-col gap-8">
        <PageHeader
          actions={
            <>
              <Button
                disabled={props.openConversation === undefined}
                onClick={props.openConversation}
                size="sm"
                variant="secondary"
              >
                Open conversation
              </Button>
              <MatePageMenu menu={props.menu} name={props.name} />
            </>
          }
          lead={<MateFace {...props.face} size={56} />}
          line={whose === "" ? undefined : whose}
          stackActionsOnPhone
          tag={
            <span className="inline-flex items-center gap-2">
              <StatePill state={state} />
              {props.automated ? <MateAutomatedMark /> : null}
            </span>
          }
          title={props.name}
        />
        {/* What needs the person, together under the head; with none of it, nothing stands here. */}
        <div className="flex min-w-0 flex-col gap-3 empty:hidden" data-mate-needs="">
          {props.operation !== undefined ? (
            <Failure
              action={
                <span className="flex gap-2">
                  {props.operation.presses.map((press) => (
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
              cause={props.operation.cause}
              data-mate-operation=""
              size="inline"
            />
          ) : state.cause === undefined ? null : (
            <Failure
              action={
                fix === undefined ? undefined : (
                  <Button
                    disabled={fix.disabled}
                    onClick={fix.onSelect}
                    size="sm"
                    variant="primary"
                  >
                    {fix.label}
                  </Button>
                )
              }
              cause={
                props.fixedBy === undefined ? state.cause : `${state.cause} · ${props.fixedBy}`
              }
              size="inline"
            />
          )}
          {props.trouble ? <Failure cause={props.trouble} size="line" /> : null}
          {props.access}
        </div>
      </div>

      {props.mainPreview}

      {props.agents}

      {props.howItWorks}

      {props.asks}

      {props.entries}

      {props.services === undefined ? null : <Section title="Services">{props.services}</Section>}

      <Section title={cost === undefined ? "Version" : "Cost and version"}>
        <Card size="rows">
          <List>
            {cost === undefined ? null : (
              <Row data-mate-cost="" line={cost} size="sm" title="Cost" />
            )}
            <MateVersion {...costAndVersion} />
          </List>
        </Card>
      </Section>
      {props.follow}
      {props.dialogs}
    </PageBody>
  );
}

/**
 * Persona, Tools and Vault, one line each: what is set, as its name or a count;
 * each row opens its page, with the › every door wears. While an answer is read its row holds its
 * place. Persona and Tools are the Mate's own server's: where this tab does not reach it they are
 * not drawn, and its head says why it does not run; with no row at all the section is not drawn.
 */
export function MateHowItWorks({
  persona,
  tools,
  vault,
  connected,
  open,
  access,
  accessRefusal = null,
  voice,
}: MateHowItWorksAnswers) {
  const rows: ReadonlyArray<{ readonly id: MateSubPage; readonly line: ReactNode }> = [
    ...(!connected
      ? []
      : [
          {
            id: "persona" as const,
            line:
              persona === undefined ? (
                <Loading label="Reading persona" shape="line" />
              ) : (
                (persona ?? "No persona yet")
              ),
          },
          {
            id: "agents" as const,
            line:
              tools === undefined ? (
                <Loading label="Reading tools" shape="line" />
              ) : tools === "failed" ? (
                <Badge dot tone="danger">
                  Couldn’t read the tools
                </Badge>
              ) : tools.length === 0 ? (
                "No tools yet"
              ) : (
                countWords(tools.length, "tool")
              ),
          },
        ]),
    ...(vault === undefined ? [] : [{ id: "vault" as const, line: vault }]),
  ];
  // A Mate this reader neither reaches nor reads the Vault of has none of them: no head over nothing.
  if (rows.length === 0) return null;
  return (
    <Section title="How it works">
      <Card size="rows">
        <List>
          {rows.map(({ id, line }) => (
            <Row
              holdLine
              key={id}
              line={line}
              meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
              pressable
              render={open(id)}
              size="sm"
              title={MATE_SUB_PAGE_TITLES[id]}
            />
          ))}
          {access === undefined ? null : (
            <Row
              control={access}
              fieldUnder
              line={
                accessRefusal === null ? (
                  "What your Mate does without asking, in all chats."
                ) : (
                  <Failure cause={accessRefusal} role="alert" size="line" />
                )
              }
              lineWraps={accessRefusal !== null}
              size="sm"
              title="Access"
            />
          )}
          {voice === undefined ? null : (
            <Row
              control={voice}
              fieldUnder
              line="How your Mate sounds, from its next call."
              size="sm"
              title="Voice"
            />
          )}
        </List>
      </Card>
    </Section>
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

/** The Mate's version and its update: one row that keeps its height and press width in every state. */
function MateVersion({ version, primary, onCheck, onUpdate, onOpenHeld }: MateCostAndVersion) {
  const { press, opens } = version;
  return (
    <Row
      control={
        press === undefined ? undefined : (
          <Button
            className="w-36"
            data-mate-update-press=""
            disabled={version.disabled || version.busy}
            onClick={press === "check" || press === "retry-check" ? onCheck : onUpdate}
            size="sm"
            variant={
              // Checking is no step: a quiet press in the text's own ink.
              press === "check"
                ? "ghost"
                : primary && !version.busy && !version.disabled
                  ? "primary"
                  : "secondary"
            }
          >
            {version.busy ? <Spinner className="size-3.5" /> : null}
            {UPDATE_LABELS[press]}
          </Button>
        )
      }
      controlStays
      data-mate-version=""
      line={
        version.line === undefined ? undefined : (
          <span
            aria-live="polite"
            className={version.tone === undefined ? undefined : LINE_INK[version.tone]}
          >
            {version.dot ? <Dot className="me-1.5 align-middle" size="sm" tone="danger" /> : null}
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
      lineWraps
      size="sm"
      title={version.title}
    />
  );
}

/** The page's ⋯: its groups apart, a held verb drawn and not pressable; none draws no ⋯. */
function MatePageMenu({
  name,
  menu,
}: {
  readonly name: string;
  readonly menu: MatePageViewProps["menu"];
}) {
  if (menu.length === 0) return null;
  return (
    <Menu>
      <MenuTrigger
        render={<Button aria-label={`More for ${name}`} size="icon-sm" variant="ghost" />}
      >
        <EllipsisIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end">
        {menu.map((group, index) => (
          <Fragment key={group[0]?.action.id ?? index}>
            {index > 0 ? <MenuSeparator /> : null}
            {group.map(({ action, label, pressable, destructive, why }) => (
              <MenuItemWithWhy
                disabled={!pressable}
                key={action.id}
                label={label}
                onClick={action.onSelect}
                variant={destructive ? "destructive" : "default"}
                why={why}
              />
            ))}
          </Fragment>
        ))}
      </MenuPopup>
    </Menu>
  );
}

/** The page while the Mate is read: its head's skeleton and its sections' place. */
export function MatePageLoading() {
  return (
    <PageBody>
      <PageHeader
        actions={<Skeleton className="h-7 w-40" />}
        aria-busy="true"
        lead={<Skeleton className="size-14" shape="pill" />}
        line={
          <span className="flex h-5 items-center">
            <Skeleton className="h-3 w-16" />
          </span>
        }
        stackActionsOnPhone
        title={<Skeleton className="block h-4 w-24" />}
      />
      <Loading count={3} label="Reading the Mate" shape="rows" />
    </PageBody>
  );
}

/** A Mate the page cannot show: gone, closed to the reader, or its list unread. */
export function MatePageUnavailable({
  title,
  line,
  cause,
}: {
  readonly title: string;
  readonly line?: string | undefined;
  readonly cause?: string | undefined;
}) {
  return (
    <PageBody>
      <PageHeader line={line} placeholder title={title} />
      {cause === undefined ? null : <Failure cause={cause} size="line" />}
    </PageBody>
  );
}

/** Words the page keeps for a part it cannot read. */
export function MatePageNotRead() {
  return <Text variant="meta">Not read</Text>;
}
