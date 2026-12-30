import { useNavigate } from "@tanstack/react-router";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { ArrowUpRightIcon, ChevronRightIcon, EyeOffIcon } from "lucide-react";
import { useState } from "react";
import { ActivityFaceMark } from "~/components/settings/ActivitySettings";
import { activityDays, type ActivityNames } from "~/components/settings/activitySettings.logic";
import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { useHourClock } from "~/hooks/useHourClock";
import { formatDayHeading } from "~/timestampFormat";
import { useActivityNames } from "~/zerops/useActivity";
import { useMateEntries, useMateEntriesMine } from "~/zerops/useMateEntries";
import { useMateRow } from "~/zerops/useMateRow";
import { useNowMs } from "~/zerops/useNowMs";
import { MatePageLink, SettingsSubPage } from "../SettingsSubPage";
import { MATE_SUB_PAGE_TITLES } from "./MatePageView";
import {
  entriesAccess,
  mateEntriesFeed,
  type EntriesPage,
  type MateEntryLine,
} from "./mateEntries.logic";
import { mateSettingsLocation } from "./mates.logic";

interface Location {
  readonly projectId: string;
  readonly groupId: string;
  readonly mate: string;
  readonly section: boolean;
}

function EntryRow({
  line,
  section,
  projectId,
}: {
  readonly line: MateEntryLine;
  readonly section: boolean;
  readonly projectId: string;
}) {
  return (
    <Row
      lead={
        line.gap ? (
          <LogoTile>
            <EyeOffIcon aria-hidden="true" />
          </LogoTile>
        ) : (
          <ActivityFaceMark face={line.face} />
        )
      }
      title={
        <span>
          {line.title}
          {line.outcome === null ? null : (
            <>
              {" "}
              <Badge tone="warning">{line.outcome}</Badge>
            </>
          )}
        </span>
      }
      titleWraps
      line={
        line.knock ? (
          <>
            {line.line}{" "}
            <InlineButton
              render={<a href={zeropsProjectUrl(projectId)} target="_blank" rel="noreferrer" />}
            >
              Open in Platform <ArrowUpRightIcon aria-hidden="true" />
            </InlineButton>
          </>
        ) : (
          line.line
        )
      }
      lineWraps
      meta={
        <Text render={<time dateTime={line.at} />} variant="meta">
          {section ? line.day + " " : null}
          {line.time}
        </Text>
      }
    />
  );
}

export function MateEntriesView({
  section,
  projectId,
  groupId,
  mate,
  name,
  back,
  pages,
  names,
  again,
  onOlder,
}: Location & {
  readonly name: string;
  readonly back: () => void;
  readonly pages: readonly EntriesPage[];
  readonly names: ActivityNames;
  readonly again: (before: string | null) => void;
  readonly onOlder: () => void;
}) {
  const now = useNowMs();
  const clock = useHourClock();
  const feed = mateEntriesFeed(pages, names, now, clock);
  const title = MATE_SUB_PAGE_TITLES.entries;
  const failure = (before: string | null) => (
    <Failure
      cause="Couldn't load who came in"
      action={
        <Button variant="secondary" size="sm" onClick={() => again(before)}>
          Try again
        </Button>
      }
    />
  );
  const notice = (words: string) => (
    <Text key={words} render={<p />} variant="description" className="px-3.5 py-2.5">
      {words}
    </Text>
  );
  const entry = (line: MateEntryLine) => (
    <EntryRow key={line.key} section={section} projectId={projectId} line={line} />
  );
  const kept = feed.state === "known" ? feed.kept : undefined;
  const about = (feed.state === "known" ? [feed.kept, feed.who] : [])
    .filter((words) => words !== undefined)
    .map((words) => (
      <span key={words} className="block">
        {words}
      </span>
    ));
  const status =
    feed.state === "reading" ? (
      <Loading shape="rows" count={3} label={title} />
    ) : feed.state === "failed" ? (
      failure(null)
    ) : feed.state === "withheld" ? (
      <EmptyState>Only this Mate's owner sees who came in.</EmptyState>
    ) : feed.state === "notKept" ? (
      <EmptyState>Not kept yet</EmptyState>
    ) : null;
  if (section) {
    if (feed.state === "withheld") return null;
    if (feed.state === "failed") return <Section title={title}>{status}</Section>;
    return (
      <Section title={title} line={kept}>
        <Card size="rows">
          <List>
            {status}
            {feed.state === "known" ? (
              <>
                {feed.notices.map(notice)}
                {feed.latest.map(entry)}
                {feed.foot ? notice(feed.foot) : null}
              </>
            ) : null}
            {feed.state === "known" && feed.lines.length > 0 ? (
              <Row
                pressable
                size="sm"
                title="Everyone who came in"
                meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
                render={<MatePageLink groupId={groupId} mate={mate} sub="entries" />}
              />
            ) : null}
          </List>
        </Card>
      </Section>
    );
  }
  return (
    <SettingsSubPage
      line={about.length ? about : undefined}
      trail={[{ label: name, onClick: back }, { label: title }]}
    >
      {feed.state === "failed" ? (
        status
      ) : feed.state !== "known" ? (
        <Card>{status}</Card>
      ) : (
        <>
          {feed.notices.length ? (
            <Card size="rows">
              <List>{feed.notices.map(notice)}</List>
            </Card>
          ) : null}
          {activityDays(feed.lines, (line) => line.at).map((day) => (
            <Section key={day.key} title={formatDayHeading(day.at, now)}>
              <Card size="rows">
                <List>{day.items.map(entry)}</List>
              </Card>
            </Section>
          ))}
          {feed.tail === "failed" ? (
            failure(feed.before)
          ) : feed.tail === "notKept" ? (
            <EmptyState>Not kept yet</EmptyState>
          ) : feed.tail !== "end" ? (
            <Button
              className="justify-self-start"
              variant="secondary"
              size="sm"
              disabled={feed.tail !== "older"}
              aria-busy={feed.tail !== "older"}
              onClick={onOlder}
            >
              {feed.tail === "older" ? null : <Spinner />}Show older
            </Button>
          ) : null}
          {feed.foot ? <Text variant="description">{feed.foot}</Text> : null}
        </>
      )}
    </SettingsSubPage>
  );
}

export function MateEntries(props: Location) {
  const access = entriesAccess(useMateEntriesMine(props.projectId), props.section);
  const [count, setCount] = useState(1);
  const { pages, again } = useMateEntries(props.projectId, access === "read" ? count : 0);
  const navigate = useNavigate();
  const { name } = useMateRow(props.projectId);
  const names = useActivityNames();
  if (access === "hidden") return null;
  return (
    <MateEntriesView
      {...props}
      name={name}
      back={() => void navigate(mateSettingsLocation(props.groupId, props.mate))}
      names={names}
      pages={access === "read" ? pages : [{ before: null, read: { state: access } }]}
      again={again}
      onOlder={() => setCount((value) => value + 1)}
    />
  );
}
