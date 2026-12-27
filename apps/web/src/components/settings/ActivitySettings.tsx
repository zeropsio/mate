/**
 * Settings › Activity: who did what in the organization — its people alone, or its
 * Mates, GitHub, HQ and Zerops' operators too — by day, newest first, each with its face, a page at
 * a time. One doer's act on many Mates at one time is one entry that opens to each. Only its Owners
 * and Admins read it; HQ says so to anyone else.
 */
import { clockWords } from "@t3tools/shared/dateWords";
import { useHourClock } from "../../hooks/useHourClock";
import {
  initialStream,
  organizationMembers,
  peopleOfMembers,
  shownProjectsAtom,
  type MembersRead,
} from "@t3tools/client-runtime/data";
import type { HqActivityShow } from "@t3tools/shared/hqActivity";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { BotIcon, ChevronRightIcon, KeyRoundIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { useRecordedMateFaces } from "~/zerops/mateFaces";
import { hqPlacementsAtom, hqPlacementStatusAtom } from "~/state/zerops";
import { useAccountOrgId, useDetailDemand, useProjection } from "~/zerops/accountData";
import {
  useActivityOpened,
  useActivityPages,
  useActivityWithheld,
  useApplicationName,
} from "~/zerops/useActivity";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";

import { GitHubIcon } from "../Icons";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { EmptyState } from "../ui/empty";
import { Failure } from "../ui/failure";
import { List } from "../ui/list";
import { Loading } from "../ui/loading";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { MateFace, PersonAvatar } from "../zerops/primitives";
import { formatDayHeading } from "../../timestampFormat";
import {
  activityFeed,
  activityReferenceLabel,
  type ActivityFace,
  type ActivityLine,
  type ActivityMany,
  type ActivityNames,
  type ActivityPage,
} from "./activitySettings.logic";
import {
  SettingsGroup,
  SettingsLines,
  SettingsPageContainer,
  useSettingsSearchTarget,
} from "./settingsLayout";

const UNREAD_MEMBERS = Atom.make<MembersRead>({
  fact: { kind: "unknown" },
  coverage: "unknown",
  stream: initialStream({ parent: null, mode: "sampled" }),
  link: null,
  members: [],
  status: "loading",
  settled: false,
  refused: false,
});

function useActivityNames(): ActivityNames {
  const orgId = useAccountOrgId();
  const clientId = useZeropsSessionOptional()?.activeOrganization?.id ?? null;
  useDetailDemand("organizationMembers", undefined, clientId);
  const { members } = useProjection(
    organizationMembers,
    orgId === null || clientId === null ? null : { orgId, clientId },
    UNREAD_MEMBERS,
  );
  const projects = useAtomValue(shownProjectsAtom, (roster) => roster.projects);
  const mates = useRecordedMateFaces();
  const application = useApplicationName();
  const placements = useAtomValue(hqPlacementsAtom);
  const placementsCurrent = useAtomValue(
    hqPlacementStatusAtom,
    ({ complete, live }) => complete && live,
  );
  return useMemo(() => {
    const people = peopleOfMembers(members);
    const named = new Map(projects.map((project) => [project.id, project.name]));
    return {
      person: (id) => people.get(id)?.called,
      picture: (id) => people.get(id)?.avatarUrl,
      mate: (id) => mates[id]?.name,
      mateLook: (id) => {
        const mate = mates[id];
        return mate === undefined ? undefined : { tint: mate.tint, shape: mate.shape };
      },
      project: (id) => named.get(id),
      application,
      listedByHq: placementsCurrent && placements !== null ? (id) => placements.has(id) : null,
    };
  }, [members, projects, mates, application, placements, placementsCurrent]);
}

/** Who did it, at a row's size: a person, a Mate's face, or the mark of a hand that is no one's. */
function Face({ face }: { readonly face: ActivityFace }) {
  switch (face.kind) {
    case "person":
      return <PersonAvatar name={face.name} picture={face.picture} size={32} />;
    case "mate":
      return face.look === null ? (
        <LogoTile>
          <BotIcon aria-hidden="true" />
        </LogoTile>
      ) : (
        <MateFace shape={face.look.shape} size={32} state="idle" tint={face.look.tint} />
      );
    case "github":
      return (
        <LogoTile>
          <GitHubIcon aria-hidden="true" />
        </LogoTile>
      );
    // What happened by itself is nobody's: the empty seat.
    case "automatic":
      return <PersonAvatar nobody size={32} />;
    case "operator":
      return <LogoTile>Z</LogoTile>;
    case "token":
      return (
        <LogoTile>
          <KeyRoundIcon aria-hidden="true" />
        </LogoTile>
      );
  }
}

/**
 * Who did what: the doer in the ink of names, the act quieter; what nobody did stands apart. Then how
 * it ended, where not as asked: in the sentence, which wraps, since a row drops a badge of its own that
 * does not fit and on a phone the act would read as done.
 */
function Said({ of }: { readonly of: Pick<ActivityLine, "face" | "who" | "what" | "outcome"> }) {
  return (
    <span>
      {of.who}{" "}
      <span className="font-normal text-muted-foreground">
        {of.face.kind === "automatic" ? `· ${of.what}` : of.what}
      </span>
      {of.outcome === null ? null : (
        <>
          {" "}
          <Badge tone="warning">{of.outcome}</Badge>
        </>
      )}
    </span>
  );
}

function At({ at }: { readonly at: string }) {
  const clock = useHourClock();
  return (
    <Text render={<time dateTime={at} />} variant="meta">
      {clockWords(at, "time", clock)}
    </Text>
  );
}

/** One entry: its face, who did what, what it was done to under it, and when. */
function EntryRow({ line }: { readonly line: ActivityLine }) {
  return (
    <div className="px-2.5 py-1" data-activity-entry={line.key}>
      <Row
        // As wide as an entry's chevron, so every time stands in one column.
        control={<span aria-hidden="true" className="size-4" />}
        lead={<Face face={line.face} />}
        line={line.subject === null ? undefined : activityReferenceLabel(line.subject)}
        meta={<At at={line.at} />}
        title={<Said of={line} />}
        titleWraps
      />
    </div>
  );
}

/** One doer's act on many Mates at one time: one entry with how many, opening to each. */
function ManyRow({ many }: { readonly many: ActivityMany }) {
  return (
    <Collapsible data-activity-entry={many.key}>
      <div className="px-2.5 py-1">
        <Row
          control={
            <ChevronRightIcon
              aria-hidden="true"
              className="size-4 text-muted-foreground transition-transform duration-200 ease-out-strong group-aria-expanded/row:rotate-90 motion-reduce:transition-none"
            />
          }
          lead={<Face face={many.face} />}
          meta={<At at={many.at} />}
          pressable
          render={<CollapsibleTrigger />}
          title={<Said of={many} />}
          titleWraps
        />
      </div>
      <CollapsiblePanel>
        <List edges="top">
          {many.lines.map((line) => (
            <EntryRow key={line.key} line={line} />
          ))}
        </List>
      </CollapsiblePanel>
    </Collapsible>
  );
}

const SHOWS = [
  { show: "people", label: "People" },
  { show: "everything", label: "Everything" },
] as const satisfies ReadonlyArray<{ readonly show: HqActivityShow; readonly label: string }>;

/** What people did, or everything. */
function ShowChoice({
  show,
  onShow,
}: {
  readonly show: HqActivityShow;
  readonly onShow: (show: HqActivityShow) => void;
}) {
  return (
    <ToggleGroup
      aria-label="Whose activity"
      onValueChange={(next) => {
        const picked = SHOWS.find((entry) => entry.show === next[0]);
        if (picked !== undefined) onShow(picked.show);
      }}
      value={[show]}
    >
      {SHOWS.map(({ show: value, label }) => (
        <Toggle key={value} value={value}>
          {label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

export function ActivityPagesView({
  show,
  onShow,
  pages,
  names,
  onOlder,
  again,
}: {
  readonly show: HqActivityShow;
  readonly onShow: (show: HqActivityShow) => void;
  readonly pages: ReadonlyArray<ActivityPage>;
  readonly names: ActivityNames;
  readonly onOlder: (next: string) => void;
  readonly again: (before: string | null) => void;
}) {
  const feed = useMemo(() => activityFeed(pages, names), [pages, names]);
  const { days, tail, stale } = feed;
  const nothing = days.length === 0;
  const retry = (before: string | null) => (
    <Button onClick={() => again(before)} size="sm" variant="secondary">
      Try again
    </Button>
  );
  // Where a found "Activity" lands.
  const targetRef = useSettingsSearchTarget<HTMLDivElement>("activity");
  return (
    <div className="grid gap-12" id="activity" ref={targetRef} tabIndex={-1}>
      {tail.kind === "withheld" ? null : (
        // Nearer to what it chooses than one day is to the next.
        <div className="-mb-6">
          <ShowChoice onShow={onShow} show={show} />
        </div>
      )}
      {tail.kind === "reading" && tail.first ? (
        <Card>
          <Loading height={480} label="The organization's activity" shape="area" />
        </Card>
      ) : tail.kind === "withheld" ? (
        <Card>
          <EmptyState>Only the organization's owners and admins see its activity.</EmptyState>
        </Card>
      ) : tail.kind === "failed" && tail.first ? (
        <Card>
          <Failure action={retry(tail.before)} cause={tail.words} />
        </Card>
      ) : nothing ? (
        <Card>
          <EmptyState>
            {show === "people"
              ? "People haven't done anything here yet."
              : "Nothing has happened here yet."}
          </EmptyState>
        </Card>
      ) : (
        days.map((day, index) => (
          <SettingsGroup
            key={day.key}
            line={
              index === 0 && stale ? "Couldn't read this again. Showing the last read." : undefined
            }
            title={formatDayHeading(day.at)}
          >
            {day.items.map((item) =>
              item.kind === "one" ? (
                <EntryRow key={item.line.key} line={item.line} />
              ) : (
                <ManyRow key={item.key} many={item} />
              ),
            )}
          </SettingsGroup>
        ))
      )}
      {nothing ? null : tail.kind === "older" || tail.kind === "reading" ? (
        // The older entries are read in the press itself: it holds its place while they come.
        <Button
          aria-busy={tail.kind === "reading" || undefined}
          className="justify-self-start"
          disabled={tail.kind === "reading"}
          onClick={tail.kind === "older" ? () => onOlder(tail.next) : undefined}
          size="sm"
          variant="secondary"
        >
          {tail.kind === "reading" ? <Spinner /> : null}
          Show older
        </Button>
      ) : tail.kind === "failed" ? (
        <SettingsLines>
          <div className="px-2.5 py-1">
            <Failure action={retry(tail.before)} cause={tail.words} />
          </div>
        </SettingsLines>
      ) : null}
    </div>
  );
}

/** What a person whose role reads no activity is shown, also when it goes while the page is open. */
const WITHHELD: ReadonlyArray<ActivityPage> = [{ before: null, read: { state: "withheld" } }];
const NO_PAGES: ReadonlyArray<null> = [];
/** The pages each view shows: its newest, until older ones are asked for. */
const NEWEST: Readonly<Record<HqActivityShow, ReadonlyArray<string | null>>> = {
  people: [null],
  everything: [null],
};

interface Shown {
  readonly show: HqActivityShow;
  readonly onShow: (show: HqActivityShow) => void;
}

function ActivityFeed({ show, onShow }: Shown) {
  const names = useActivityNames();
  const withheld = useActivityWithheld();
  const [cursors, setCursors] = useState(NEWEST);
  const { pages, again } = useActivityPages(show, withheld ? NO_PAGES : cursors[show]);
  useActivityOpened(show);
  return (
    <ActivityPagesView
      show={show}
      onShow={onShow}
      pages={withheld ? WITHHELD : pages}
      names={names}
      onOlder={(next) => setCursors((shown) => ({ ...shown, [show]: [...shown[show], next] }))}
      again={again}
    />
  );
}

export function ActivitySettings(shown: Shown) {
  const orgId = useAccountOrgId();
  return (
    <SettingsPageContainer>
      <ActivityFeed key={orgId} {...shown} />
    </SettingsPageContainer>
  );
}
