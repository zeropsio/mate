import { listWords } from "@t3tools/shared/listWords";
import type { DevWorkRead } from "@t3tools/client-runtime/data/devWork";
import type { MateCardState } from "@t3tools/client-runtime/data/mateCard";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { ChevronRightIcon, EllipsisIcon, SquareKanbanIcon } from "lucide-react";
import { Fragment, type ReactElement, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { MoneyRow } from "~/components/ui/money";
import { PageHeader } from "~/components/ui/page-header";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";
import { StatePill } from "~/components/ui/status-mark";
import { Text } from "~/components/ui/text";
import { MateAutomatedMark } from "~/components/zerops/MateAutomatedMark";
import type { MateOperationWord } from "~/components/zerops/mateActions/mateMenu.logic";
import { DraftRow, DraftsTogether } from "~/components/zerops/primitives/DraftRow";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { PlatformLink } from "~/components/zerops/primitives/PlatformLink";
import { PreviewRow } from "~/components/zerops/primitives/PreviewRow";
import { PAGE_TAB_BODY } from "~/components/zerops/project/pageLayout";

import { PlaceServiceList } from "../places/PlaceServiceList";
import type { BandServiceRow } from "../places/places.logic";
import type { MateSubPage } from "../settingsNext.logic";
import type { MateVersionRow } from "./mateLead.logic";
import type { MatePageMenuGroup } from "./mates.logic";
import type { MateFaceReading } from "./MatesView";

/** A Mate's pages below its own, as their rows and trails name them. */
export const MATE_SUB_PAGE_TITLES = {
  persona: "Persona",
  tools: "Tools",
  addresses: "Addresses",
  vault: "Vault",
} as const satisfies Record<MateSubPage, string>;

/** A press the page draws: its words, whether it can be pressed now, and what it runs. */
export interface MatePagePress {
  readonly label: string;
  readonly disabled?: boolean | undefined;
  readonly onSelect?: (() => void) | undefined;
}

/** How the Mate works, as its own server says it: each row opens its page. */
export interface MateHowItWorksAnswers {
  /** The Mate's name: a Mate not reached says its pages open once it runs. */
  readonly name: string;
  /** Its persona's name; `null` for none; unread while undefined. */
  readonly persona: string | null | undefined;
  /** The tools its person added; unread while undefined. */
  readonly tools: ReadonlyArray<string> | "failed" | undefined;
  /** Its Vault's count, where the reader's Zerops role reads its project. */
  readonly vault: string | undefined;
  /** Whether this tab reaches the Mate: a Mate not reached opens none of its pages. */
  readonly connected: boolean;
  readonly open: (page: MateSubPage) => ReactElement;
  /** Its drafts setting (`ServerSettings.drafts`) and its change; unread while undefined. */
  readonly drafts?:
    | {
        readonly value: keyof typeof MATE_DRAFTS_WORDS;
        readonly choose: (value: keyof typeof MATE_DRAFTS_WORDS) => void;
      }
    | undefined;
}

/** The Mate's drafts setting in the person's words (product.md, One draft). */
export const MATE_DRAFTS_WORDS = {
  "step-by-step": {
    label: "Step by step",
    line: "Each reply shows its Draft's card and steps",
  },
  "one-draft": {
    label: "One draft",
    line: "A conversation's asks go on with its open Draft; replies show only its head",
  },
} as const;

/** Where the Mate runs: its own Zerops project's services and cost, its reach on Stage and Production, and its version. */
export interface MateWhereItRuns {
  /** Its project's last 30 days, where billing reads it. */
  readonly costCents: number | undefined;
  /** Its own Zerops project's services (`bandServiceRows`), where the reader's role reads them. */
  readonly services:
    | { readonly rows: ReadonlyArray<BandServiceRow>; readonly cents: number | undefined }
    | undefined;
  /** Its reach on Stage and Production, where the reader reads it. */
  readonly reach: ReactNode;
  readonly version: MateVersionRow;
  /** The version's press is the page's primary: nothing above it carries one. */
  readonly primary: boolean;
  readonly onCheck?: (() => void) | undefined;
  readonly onUpdate?: (() => void) | undefined;
  /** Stops the run the Mate's update waits on. */
  readonly onStopHeld?: (() => void) | undefined;
}

export interface MatePageViewProps {
  readonly groupId: string;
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
  /** Its project on Zerops, where the reader's role reads it there. */
  readonly platformHref?: string | undefined;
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
  /** Its own Drafts, started tasks and Previews (`devWork` for this Mate); none while read or not reached. */
  readonly work: DevWorkRead | undefined;
  /** Its one link, the next release (`MateNextReleaseList`); none before it has a project. */
  readonly addresses?: ReactNode;
  readonly agents?: ReactNode;
  /** Persona, Tools and Vault (`MateHowItWorks`), where the Mate is reached. */
  readonly howItWorks?: ReactNode;
  readonly whereItRuns: MateWhereItRuns;
  readonly dialogs?: ReactNode;
}

/**
 * A Mate's own page (`?tab=mates&mate=<key>`) over its answers: its head with Open conversation
 * and ⋯, why it cannot work with its fix or who may fix it, its Work, Agents, How it works and
 * Where it runs. Pure, so the design flow draws it with fixtures.
 */
export function MatePageView(props: MatePageViewProps) {
  const { state, fix, work, whereItRuns } = props;
  const whose = [props.whose, props.readsConversation ? "you can read its conversation" : undefined]
    .filter((part) => part !== undefined)
    .join(" · ");
  return (
    <div className={PAGE_TAB_BODY} data-mate-page="">
      <PageHeader
        actions={
          <>
            {props.platformHref === undefined ? null : <PlatformLink href={props.platformHref} />}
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
              <Button disabled={fix.disabled} onClick={fix.onSelect} size="sm" variant="primary">
                {fix.label}
              </Button>
            )
          }
          cause={props.fixedBy === undefined ? state.cause : `${state.cause} · ${props.fixedBy}`}
          size="inline"
        />
      )}
      {props.trouble ? <Failure cause={props.trouble} size="line" /> : null}

      {work === undefined ? null : <MateWork groupId={props.groupId} work={work} />}

      {props.addresses === undefined ? null : (
        <Section title="Addresses">
          <Card size="sm">{props.addresses}</Card>
        </Section>
      )}

      {props.agents}

      {props.howItWorks}

      <Section title="Where it runs">
        {whereItRuns.services === undefined ? null : (
          <Card size="rows">
            <PlaceServiceList
              rows={whereItRuns.services.rows}
              totalCents={whereItRuns.services.cents}
            />
          </Card>
        )}
        <Card size="rows">
          <List>
            {whereItRuns.services !== undefined ? null : (
              <Row
                control={
                  whereItRuns.costCents === undefined ? undefined : (
                    <Text className="whitespace-nowrap" variant="meta">
                      <MoneyRow usd={whereItRuns.costCents / 100} /> last 30 days
                    </Text>
                  )
                }
                controlStays
                size="sm"
                title="Its computer, Draft pool and Preview"
              />
            )}
            {whereItRuns.reach === undefined ? null : (
              <Row line={whereItRuns.reach} lineWraps size="sm" title="Stage and Production" />
            )}
            <MateVersion {...whereItRuns} />
          </List>
        </Card>
      </Section>
      {props.dialogs}
    </div>
  );
}

/**
 * Its open Drafts, the tasks it started with no Draft yet (as its app bar lists them) and its
 * Previews; what every Draft shares said once in the head. It claims no Draft only once its work is
 * read.
 */
function MateWork({ groupId, work }: { readonly groupId: string; readonly work: DevWorkRead }) {
  const none = work.drafts.length === 0 && work.started.length === 0;
  return (
    <Section
      count={work.drafts.length + work.started.length + work.previews.length}
      line={
        work.together.state === undefined && !work.together.noAddress ? undefined : (
          <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-1.5">
            <DraftsTogether after={false} together={work.together} />
          </span>
        )
      }
      title="Work"
    >
      <Card size="rows">
        <List>
          {none && work.draftsUnread !== true ? (
            <EmptyState size="row">No Draft open.</EmptyState>
          ) : null}
          {work.drafts.map((draft) => (
            <DraftRow draft={draft} groupId={groupId} key={draft.key} together={work.together} />
          ))}
          {work.started.map((task) => (
            <Row
              key={task.key}
              lead={<SquareKanbanIcon aria-hidden="true" />}
              line={MATE_BAR_WORDS.noDraft}
              size="sm"
              title={task.title}
              titleWraps
            />
          ))}
          {work.previews.map((preview) => (
            <PreviewRow groupId={groupId} key={preview.key} preview={preview} />
          ))}
        </List>
      </Card>
    </Section>
  );
}

function nameList(names: ReadonlyArray<string>, limit: number, empty: string): string {
  if (names.length === 0) return empty;
  if (names.length <= limit) return names.join(", ");
  return listWords([...names.slice(0, 3), `${String(names.length - 3)} more`]);
}

/**
 * Persona, Tools and Vault, one line each; each row opens its page where the Mate is reached, with
 * the › every door wears. While its server is read the rows hold their place; a Mate not reached
 * says once why Persona and Tools do not open.
 */
export function MateHowItWorks({
  name,
  persona,
  tools,
  vault,
  connected,
  open,
  drafts,
}: MateHowItWorksAnswers) {
  const rows: ReadonlyArray<{
    readonly id: MateSubPage | "unreached";
    readonly line: ReactNode;
    readonly opens: boolean;
  }> = [
    ...(connected
      ? []
      : [{ id: "unreached" as const, line: `They open when ${name} runs`, opens: false }]),
    ...(!connected
      ? []
      : [
          {
            id: "persona" as const,
            line:
              persona === undefined ? (
                <Loading label="Reading persona" shape="line" />
              ) : (
                (persona ?? "No persona")
              ),
            opens: true,
          },
          {
            id: "tools" as const,
            line:
              tools === undefined ? (
                <Loading label="Reading tools" shape="line" />
              ) : tools === "failed" ? (
                <Badge dot tone="danger">
                  Couldn’t read the tools
                </Badge>
              ) : (
                nameList(tools, 4, "None added")
              ),
            opens: true,
          },
        ]),
    ...(vault === undefined ? [] : [{ id: "vault" as const, line: vault, opens: true }]),
  ];
  return (
    <Section title="How it works">
      <Card size="rows">
        <List>
          {!connected || drafts === undefined ? null : (
            <Row
              data-mate-drafts={drafts.value}
              line={MATE_DRAFTS_WORDS[drafts.value].line}
              meta={
                <Select
                  value={drafts.value}
                  onValueChange={(value) => {
                    if (value === "step-by-step" || value === "one-draft") drafts.choose(value);
                  }}
                >
                  <SelectTrigger aria-label="Drafts" size="sm">
                    <SelectValue>{MATE_DRAFTS_WORDS[drafts.value].label}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    {(["step-by-step", "one-draft"] as const).map((value) => (
                      <SelectItem key={value} value={value}>
                        {MATE_DRAFTS_WORDS[value].label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              }
              size="sm"
              title="Drafts"
            />
          )}
          {rows.map(({ id, line, opens }) => (
            <Row
              key={id}
              line={line}
              size="sm"
              title={id === "unreached" ? "Persona and Tools" : MATE_SUB_PAGE_TITLES[id]}
              {...(opens &&
                id !== "unreached" && {
                  holdLine: true,
                  meta: <ChevronRightIcon aria-hidden="true" className="size-4" />,
                  pressable: true,
                  render: open(id),
                })}
            />
          ))}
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
  "stop-held": "Stop it",
} as const;

const LINE_INK = {
  muted: "text-muted-foreground",
  update: "text-update-role",
  failed: "text-status-failed-text",
} as const;

/** The Mate's version and its update: one row that keeps its height and press width in every state. */
function MateVersion({ version, primary, onCheck, onUpdate, onStopHeld }: MateWhereItRuns) {
  const { press } = version;
  return (
    <Row
      control={
        press === undefined ? undefined : (
          <Button
            className="w-36"
            data-mate-update-press=""
            disabled={version.disabled || version.busy}
            onClick={
              press === "check" || press === "retry-check"
                ? onCheck
                : press === "stop-held"
                  ? onStopHeld
                  : onUpdate
            }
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
            {group.map(({ action, label, pressable, destructive }) => (
              <MenuItem
                disabled={!pressable}
                key={action.id}
                onClick={action.onSelect}
                variant={destructive ? "destructive" : "default"}
              >
                {label}
              </MenuItem>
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
    <div className={PAGE_TAB_BODY}>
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
    </div>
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
    <div className={PAGE_TAB_BODY}>
      <PageHeader line={line} placeholder title={title} />
      {cause === undefined ? null : <Failure cause={cause} size="line" />}
    </div>
  );
}

/** Words the page keeps for a part it cannot read. */
export function MatePageNotRead() {
  return <Text variant="meta">Not read</Text>;
}
