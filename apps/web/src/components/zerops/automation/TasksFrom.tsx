/**
 * Where a project's tasks come from, the first group of its Automation page: the Board, where
 * tasks are added by hand, with how many wait for a Mate; then each source, its mark, what it is,
 * and where or when and how it was last heard. For an Owner or Admin a source's row opens its form
 * as the page's next level (`?source=<kind>`), where its Stop and its Delete live, and *Add* offers
 * every kind; with no source but the Board, the kinds stand in the card as presses. A channel whose
 * app the organization no longer has connected says so, and *Connect* opens its form, which
 * connects it there. Anyone else reads the sources HQ lets them read.
 */
import { PlusIcon } from "lucide-react";
import { useEffectEvent, useLayoutEffect, useRef, type ReactElement, type ReactNode } from "react";

import { PageRow, PageRows, RowOpens } from "~/components/settingsNext/pageRows";
import { useHourClock } from "~/hooks/useHourClock";

import { readingWords } from "../../settings/automatedMatesSettings.logic";
import { SourceReading } from "../../settings/SourceReading";
import { Button } from "../../ui/button";
import { LogoTile } from "../../ui/logo-tile";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Section } from "../../ui/section";
import { SectionHelp } from "../../ui/section-help";
import { Text } from "../../ui/text";
import type { SourceRow } from "../projectAutomation/projectAutomation.logic";
import { AUTOMATION_WORDS } from "./automationWords";
import { SourceMark } from "./marks";
import { SOURCE_KINDS, type SourceKind } from "./sourceKinds";

/** What an Owner or Admin does with the sources. */
export interface TasksFromControls {
  /** A kind of source chosen from *Add*: its form. */
  readonly onTakeFrom: (kind: SourceKind) => void;
  /** A source's row, pressed, or its *Connect*: its form. */
  readonly onEdit: (row: SourceRow) => void;
  readonly onReadAgain: (source: Exclude<SourceKind, "github">) => void;
}

export function TasksFromView({
  sources,
  admin,
  waiting,
  board,
}: {
  readonly sources: {
    readonly rows: ReadonlyArray<SourceRow>;
    /** Some sources are refused to the reader: what is shown is not every source. */
    readonly withheld: boolean;
  };
  readonly admin: TasksFromControls | undefined;
  /** Tasks waiting for a Mate to be free, as HQ counts them; 0 where it says none. */
  readonly waiting: number;
  /** The Board's page, as a link element. */
  readonly board: ReactElement;
}) {
  const { rows } = sources;
  const none = rows.length === 0;
  return (
    <Section
      action={
        admin === undefined || none ? undefined : (
          <Menu>
            <MenuTrigger render={<Button size="sm" variant="secondary" />}>
              <PlusIcon aria-hidden="true" />
              {AUTOMATION_WORDS.add}
            </MenuTrigger>
            <MenuPopup align="end">
              {SOURCE_KINDS.map((entry) => (
                <MenuItem
                  key={entry.kind}
                  onClick={() => {
                    admin.onTakeFrom(entry.kind);
                  }}
                >
                  <SourceMark kind={entry.kind} />
                  {entry.label}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
        )
      }
      data-zerops-surface="automation-tasks-from"
      help={<TasksFromHelp />}
      title={AUTOMATION_WORDS.tasksFrom}
    >
      <PageRows aria-label={AUTOMATION_WORDS.tasksFrom}>
        <PageRow
          end={
            <>
              {waiting > 0 ? (
                <Text render={<span />} variant="description">
                  {AUTOMATION_WORDS.waiting(waiting)}
                </Text>
              ) : null}
              <RowOpens />
            </>
          }
          lead={
            <LogoTile>
              <SourceMark kind="board" />
            </LogoTile>
          }
          line={AUTOMATION_WORDS.byHand}
          render={board}
          title={AUTOMATION_WORDS.board}
        />
        {rows.map((row) => (
          <SourceRowView admin={admin} key={row.key} row={row} />
        ))}
        {none && admin !== undefined ? (
          // No source but the Board: the kinds to pick from, in the card.
          <div className="flex flex-wrap gap-2 px-5 py-4" data-zerops-surface="source-kinds">
            {SOURCE_KINDS.map((entry) => (
              <Button
                key={entry.kind}
                onClick={() => {
                  admin.onTakeFrom(entry.kind);
                }}
                size="sm"
                variant="secondary"
              >
                <SourceMark kind={entry.kind} />
                {entry.label}
              </Button>
            ))}
          </div>
        ) : null}
      </PageRows>
      {sources.withheld ? (
        <Text render={<p />} variant="note">
          Owners and admins see every source.
        </Text>
      ) : null}
    </Section>
  );
}

function SourceRowView({
  row,
  admin,
}: {
  readonly row: SourceRow;
  readonly admin: TasksFromControls | undefined;
}) {
  const clock = useHourClock();
  const failed = row.kind === "failed";
  const disconnected = (row.kind === "slack" || row.kind === "discord") && row.disconnected;
  const said = row.reading === undefined ? null : readingWords(row.reading, clock);
  // What works is said on the row's one line; only what is wrong stands under it, with why.
  const wrong = said !== null && said.label !== null;
  const line = [row.detail, wrong ? null : (said?.line.replace(/\.$/u, "") ?? null)]
    .filter((part) => part !== null && part !== "")
    .join(" · ");
  const lead = (
    <LogoTile>
      <SourceMark kind={failed ? row.source : row.kind} />
    </LogoTile>
  );
  if (failed)
    return (
      <div data-zerops-source="failed">
        <PageRow
          fix={
            admin === undefined ? undefined : (
              <Button
                onClick={() => {
                  admin.onReadAgain(row.source);
                }}
                size="sm"
                variant="ghost"
              >
                Try again
              </Button>
            )
          }
          lead={lead}
          title={
            <Text render={<span />} role="alert" variant="error">
              {row.title}
            </Text>
          }
        />
      </div>
    );
  const opens = admin === undefined ? undefined : () => admin.onEdit(row);
  return (
    <div data-zerops-source={row.kind}>
      <PageRow
        below={row.reading && wrong ? <SourceReading reading={row.reading} /> : undefined}
        end={opens === undefined || disconnected ? undefined : <RowOpens />}
        fix={
          disconnected && opens !== undefined ? (
            <Button onClick={opens} size="sm" variant="secondary">
              Connect
            </Button>
          ) : undefined
        }
        lead={lead}
        line={
          disconnected ? (
            <span className="text-status-attention-text">Not connected</span>
          ) : line === "" ? undefined : (
            <span className="whitespace-normal wrap-anywhere">{line}</span>
          )
        }
        onPress={disconnected ? undefined : opens}
        title={row.kind === "github" ? `${row.title} ${row.label}` : row.title}
      />
    </div>
  );
}

/**
 * The sources read again as the page comes back from a source's form, or goes to another's: what
 * was changed there, or elsewhere meanwhile, stands in the list and the form.
 */
export function useSourcesReadOnReturn(
  open: SourceKind | undefined,
  onReadAgain: ((source: Exclude<SourceKind, "github">) => void) | undefined,
) {
  const previous = useRef(open);
  const refresh = useEffectEvent(() => {
    for (const { kind } of SOURCE_KINDS)
      if (kind !== "github" && (open === undefined || kind === open)) onReadAgain?.(kind);
  });
  useLayoutEffect(() => {
    if (previous.current === open) return;
    previous.current = open;
    refresh();
  }, [open]);
}

export function TasksFromHelp(): ReactNode {
  return (
    <SectionHelp
      about={AUTOMATION_WORDS.tasksFrom}
      words={[
        {
          name: AUTOMATION_WORDS.tasksFrom,
          line: "Where tasks arrive by themselves. The Board is always one.",
        },
      ]}
    />
  );
}
