/**
 * Where the project takes tasks from: the Board's Task sources page, in its column under its head,
 * whose Task sources press stands pressed over it and, like Esc, gives the Board's lanes back
 * (`sourcesToggle`). Each source its mark, what it is, and under it where or
 * when and how many of its tasks wait. For an Owner or Admin a row opens its form as the page's
 * next level, with "← Task sources" back to the list — its Stop and its Delete live there — and
 * *Add…* offers every kind; with none set yet,
 * the page says so and what a source does, over the kinds to pick from, each with its mark.
 */
import {
  ArrowLeftIcon,
  CalendarClockIcon,
  ChevronRightIcon,
  HashIcon,
  MessagesSquareIcon,
  WebhookIcon,
} from "lucide-react";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, type ReactNode } from "react";

import { cn } from "~/lib/utils";

import { useHourClock } from "../../../hooks/useHourClock";
import { readingWords } from "../../settings/automatedMatesSettings.logic";
import { SourceReading } from "../../settings/SourceReading";
import { GitHubIcon } from "../../Icons";
import { Button } from "../../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Row } from "../../ui/row";
import { Text } from "../../ui/text";
import { BOARD_ROW, LaneHeading } from "./BoardList";
import type { SourceControls } from "./boardView";
import { SOURCES_WORDS, type SourceRow } from "./projectAutomation.logic";
import { SOURCE_KINDS, type SourceKind } from "../automation/sourceKinds";

/** A source's mark: GitHub's, a channel's, a webhook, a schedule, as a task's card has them. */
function SourceMark({ kind }: { readonly kind: SourceKind }) {
  const Icon =
    kind === "github"
      ? GitHubIcon
      : kind === "slack"
        ? HashIcon
        : kind === "discord"
          ? MessagesSquareIcon
          : kind === "webhook"
            ? WebhookIcon
            : CalendarClockIcon;
  return <Icon aria-hidden="true" className="size-4 text-muted-foreground" />;
}

/** What each kind's form is for, over the form. */
const SOURCE_FORM_WORDS: Record<
  SourceKind,
  { readonly title: string; readonly description: string }
> = {
  github: {
    title: "Take tasks from GitHub issues",
    description:
      "Issues carrying the label on one of the project's GitHub repositories become tasks for its automated Mates.",
  },
  slack: {
    title: "Take tasks from a Slack channel",
    description:
      "A message that mentions Mate in the channel becomes a task; its thread follows it.",
  },
  discord: {
    title: "Take tasks from a Discord channel",
    description: "Use /mate in the channel to ask for a task.",
  },
  webhook: {
    title: "Webhooks",
    description:
      "Send a POST request with a JSON title and body. Sign it with the webhook's secret.",
  },
  schedule: {
    title: "Schedules",
    description: "A brief the project's automated Mates get as a task each time it is due.",
  },
};

/** What a kind's form is titled: its page's heading, or a sheet's title over the chat. */
export function sourceFormTitle(kind: SourceKind): string {
  return SOURCE_FORM_WORDS[kind].title;
}

/** One source's form, inline on its page: what it is for, then the form itself. */
export function SourceForm({
  kind,
  children,
}: {
  readonly kind: SourceKind;
  readonly children: ReactNode;
}) {
  const words = SOURCE_FORM_WORDS[kind];
  return (
    <section
      aria-label={words.title}
      className="grid min-w-0 gap-4"
      data-zerops-surface="project-source-form"
    >
      <Text className="m-0 max-w-[76ch]" render={<p />} variant="description">
        {words.description}
      </Text>
      {children}
    </section>
  );
}

export function TaskSourcesView({
  sources,
  admin,
  form,
  onBoard,
}: {
  readonly sources: {
    readonly rows: ReadonlyArray<SourceRow>;
    /** Some sources are refused to the reader: what is shown is not every source. */
    readonly withheld: boolean;
  };
  readonly admin: SourceControls | undefined;
  /** The source whose form stands as the page's next level, and the way back to the list. */
  readonly form?:
    | {
        readonly kind: SourceKind;
        readonly body: ReactNode;
        readonly onBack: () => void;
      }
    | undefined;
  /** The Board's lanes again: Esc anywhere on the page outside a field, a menu or a dialog. */
  readonly onBoard: () => void;
}) {
  useEscapeToBoard(onBoard);
  const open = form?.kind;
  const previous = useRef(open);
  const refresh = useEffectEvent(() => {
    for (const { kind } of SOURCE_KINDS)
      if (kind !== "github" && (open === undefined || kind === open)) admin?.onReadAgain(kind);
  });
  useLayoutEffect(() => {
    if (previous.current === open) return;
    previous.current = open;
    refresh();
  }, [open]);
  if (form !== undefined)
    return (
      <div className="grid min-w-0 gap-4" data-settings-sub-page="">
        <div className="grid min-w-0 justify-items-start gap-1">
          <Button
            className="-ms-2.5"
            data-zerops-sources-back=""
            onClick={form.onBack}
            size="sm"
            variant="ghost-muted"
          >
            <ArrowLeftIcon aria-hidden="true" />
            {SOURCES_WORDS.name}
          </Button>
          <LaneHeading name={SOURCE_FORM_WORDS[form.kind].title} />
        </div>
        <SourceForm kind={form.kind}>{form.body}</SourceForm>
      </div>
    );
  const { rows } = sources;
  const none = rows.length === 0;
  const count = rows.filter((row) => row.kind !== "failed").length;
  return (
    <div
      className={cn("grid min-w-0 gap-4", BOARD_ROW.lane)}
      data-settings-sub-page=""
      data-zerops-board={SOURCES_WORDS.name}
      data-zerops-surface="project-automation-sources"
    >
      <div>
        <LaneHeading
          action={
            admin === undefined || none ? undefined : (
              <Menu>
                <MenuTrigger render={<Button size="sm" variant="secondary" />}>Add…</MenuTrigger>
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
          count={count === 0 ? undefined : count}
          name={SOURCES_WORDS.name}
        />
        {!none ? (
          <ul className={BOARD_ROW.rows}>
            {rows.map((row) => (
              <SourceRowView admin={admin} key={row.key} row={row} />
            ))}
          </ul>
        ) : (
          // No source yet: the page says so and what one does, then the kinds to pick from.
          <div className="flex flex-col gap-3 px-3 pt-0.5 pb-2">
            <Text className="m-0 max-w-[76ch]" render={<p />} variant="description">
              {sources.withheld ? "No sources visible." : SOURCES_WORDS.none}
            </Text>
            {admin === undefined ? null : (
              <div className="flex flex-wrap gap-2">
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
            )}
          </div>
        )}
        {sources.withheld ? (
          <Text className="m-0 px-2.5 pt-1.5 pb-0.5" render={<p />} variant="note">
            Owners and admins see every source.
          </Text>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Esc on the Task sources page gives the Board's lanes back, as the head's pressed Task sources
 * does. Escape a field, a menu or a dialog takes first is theirs: an open menu or dialog closes
 * itself and marks the key taken, and Esc in a field never throws away what is typed there.
 */
function useEscapeToBoard(onBoard: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest(
          "input, textarea, select, [contenteditable], [role=menu], [role=dialog]",
        )
      )
        return;
      event.preventDefault();
      onBoard();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onBoard]);
}

function SourceRowView({
  row,
  admin,
}: {
  readonly row: SourceRow;
  readonly admin: SourceControls | undefined;
}) {
  const failed = row.kind === "failed";
  const disconnected = (row.kind === "slack" || row.kind === "discord") && row.disconnected;
  const clock = useHourClock();
  const said = row.reading === undefined ? null : readingWords(row.reading, clock);
  // What works is said on the row's one line; only what is wrong stands under it, with why.
  const wrong = said !== null && said.label !== null;
  const line = [row.detail, row.meta, wrong ? null : (said?.line.replace(/\.$/u, "") ?? null)]
    .filter((part) => part !== null && part !== "")
    .join(" · ");
  const cells = (
    <>
      <span className={BOARD_ROW.lead}>
        <SourceMark kind={failed ? row.source : row.kind} />
      </span>
      <span className={BOARD_ROW.text}>
        <span
          className={cn(BOARD_ROW.title, failed && "text-status-failed-text")}
          role={failed ? "alert" : undefined}
        >
          {row.title}
          {row.kind === "github" ? ` ${row.label}` : null}
        </span>
        {disconnected ? (
          <span className={cn(BOARD_ROW.meta, "text-status-attention-text")}>Not connected</span>
        ) : line === "" ? null : (
          <span className={cn(BOARD_ROW.meta, "whitespace-normal wrap-anywhere")}>{line}</span>
        )}
        {row.reading && wrong ? <SourceReading reading={row.reading} /> : null}
      </span>
      {admin === undefined || failed || disconnected ? null : (
        <ChevronRightIcon
          aria-hidden="true"
          className="col-start-3 row-start-1 ms-3 size-4 self-center justify-self-end text-muted-foreground"
        />
      )}
    </>
  );
  return (
    <li className={BOARD_ROW.row} data-zerops-source={row.kind}>
      {admin === undefined ? (
        <Row className="row-start-1 items-center" columns>
          {cells}
        </Row>
      ) : (
        <Row
          className="row-start-1 items-center"
          columns
          data-press=""
          onClick={() => {
            admin.onEdit(row);
          }}
          pressable
          render={<button type="button" />}
        >
          {cells}
        </Row>
      )}
      {admin === undefined ? null : failed ? (
        <span className={BOARD_ROW.seat}>
          <Button
            onClick={() => {
              admin.onReadAgain(row.source);
            }}
            size="sm"
            variant="ghost"
          >
            Try again
          </Button>
        </span>
      ) : disconnected ? (
        <span className={BOARD_ROW.seat}>
          <Button onClick={admin.onOpenSettings} size="sm" variant="secondary">
            Connect
          </Button>
        </span>
      ) : null}
    </li>
  );
}
