/** Where a project takes its Board tasks from, and where an Owner or Admin manages the sources. */
import {
  CalendarClockIcon,
  ChevronRightIcon,
  HashIcon,
  MessagesSquareIcon,
  WebhookIcon,
} from "lucide-react";

import { GitHubIcon } from "../../Icons";
import { Button, InlineButton } from "../../ui/button";
import { List } from "../../ui/list";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Row } from "../../ui/row";
import { Section } from "../../ui/section";
import { Text } from "../../ui/text";
import type { SourceControls } from "./boardView";
import {
  SOURCE_KINDS,
  SOURCES_WORDS,
  type SourceKind,
  type SourceRow,
} from "./projectAutomation.logic";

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

export function BoardSources({
  sources,
  admin,
}: {
  readonly sources: {
    readonly rows: ReadonlyArray<SourceRow>;
    /** Some sources are refused to the reader: what is shown is not every source. */
    readonly withheld: boolean;
  };
  readonly admin: SourceControls | undefined;
}) {
  const { rows } = sources;
  const none = rows.length === 0;
  if (none && !sources.withheld && admin === undefined) return null;
  const count = rows.filter((row) => row.kind !== "failed").length;
  return (
    <Section
      action={
        admin === undefined ? undefined : (
          <Menu>
            <MenuTrigger render={<Button size="sm" variant="secondary" />}>Add</MenuTrigger>
            <MenuPopup align="end">
              {SOURCE_KINDS.map((entry) => (
                <MenuItem key={entry.kind} onClick={() => admin.onTakeFrom(entry.kind)}>
                  <SourceMark kind={entry.kind} />
                  {entry.label}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
        )
      }
      count={count === 0 ? undefined : count}
      data-zerops-board={SOURCES_WORDS.name}
      data-zerops-surface="project-automation-sources"
      level={3}
      title={SOURCES_WORDS.name}
    >
      {!none ? (
        <List edges render={<ul />}>
          {rows.map((row) => (
            <SourceRowView admin={admin} key={row.key} row={row} />
          ))}
        </List>
      ) : admin === undefined ? null : (
        <Text render={<p />} variant="description">
          {SOURCES_WORDS.none}
        </Text>
      )}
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
  readonly admin: SourceControls | undefined;
}) {
  const failed = row.kind === "failed";
  const disconnected = (row.kind === "slack" || row.kind === "discord") && row.disconnected;
  const line = [row.detail, row.meta].filter((said) => said !== null).join(" · ");
  const title = row.kind === "github" ? row.title + " " + row.label : row.title;
  const edit = admin === undefined ? undefined : () => admin.onEdit(row);
  const opens = edit !== undefined && !failed && !disconnected;
  const control =
    admin === undefined ? undefined : failed ? (
      <Button onClick={() => admin.onReadAgain(row.source)} size="sm" variant="ghost">
        Try again
      </Button>
    ) : disconnected ? (
      <Button onClick={admin.onOpenSettings} size="sm" variant="secondary">
        Connect
      </Button>
    ) : (
      <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
    );
  const words = failed ? (
    <Text role="alert" variant="error">
      {title}
    </Text>
  ) : (
    title
  );
  return (
    <li data-zerops-source={row.kind}>
      <Row
        className="[&_[data-slot=row-line]]:wrap-anywhere"
        control={control}
        controlStays
        lead={<SourceMark kind={failed ? row.source : row.kind} />}
        line={
          disconnected ? (
            <span className="text-status-attention-text">Not connected</span>
          ) : (
            line || undefined
          )
        }
        lineWraps
        pressable={opens}
        render={opens ? <Button onClick={edit} variant="bare" /> : undefined}
        setting
        size="sm"
        title={
          edit !== undefined && !opens ? (
            <InlineButton onClick={edit} tone="plain">
              {words}
            </InlineButton>
          ) : (
            words
          )
        }
      />
    </li>
  );
}
