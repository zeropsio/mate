/**
 * The one subject heading a side panel: the version of the Mate's app everything under it is
 * about. Its press opens every version to switch to (each open Draft, newest first, the merged app,
 * the project's Stage), then Production's door last, which opens at its own address in a browser
 * tab and never beside the chat (`framedPlace`).
 */
import {
  PLACE_STOP,
  PLACE_WORDS as VERSION_WORDS,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { ArrowUpRightIcon, ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { Skeleton } from "~/components/ui/skeleton";
import { StopGlyph } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { ChangeName, ChangeStopGlyph, ChangeNumberInk } from "~/components/zerops/ChangeToken";
import { useChangeTokenFace } from "~/zerops/useChangeTokenFace";

import { sameSubject, type PanelSubject, type PanelVersions } from "./sidePanel.logic";

/** The words of the menu and its rows. */
const SUBJECT_WORDS = {
  menu: "Which version the panel shows",
  waits: "Waits on you",
  production: "Production",
  ownTab: "Opens in a new tab",
  nothingLive: "Nothing live yet",
  reading: "Reading which version to show",
} as const;

/** A version's name where no change token names it: its place's own word and mark. */
function PlaceName({ place }: { readonly place: "main" | "stage" }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <StopGlyph label={VERSION_WORDS[place]} stop={PLACE_STOP[place]} />
      <span className="truncate font-medium text-foreground">{VERSION_WORDS[place]}</span>
    </span>
  );
}

/** A Draft by its change's one face: its stop's glyph, `#N` and its title. */
function DraftName({
  groupId,
  number,
  title,
  waits,
}: {
  readonly groupId: string;
  readonly number: number;
  readonly title: string | undefined;
  readonly waits: boolean;
}) {
  const face = useChangeTokenFace(groupId, { number });
  if (!waits)
    return (
      <ChangeName
        face={face.title === undefined && title !== undefined ? { ...face, title } : face}
      />
    );
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="inline-flex shrink-0 items-center gap-1.5">
        <ChangeStopGlyph face={face} waits />
        <ChangeNumberInk face={face} />
      </span>
      <span className="truncate font-medium text-foreground">{face.title ?? title}</span>
    </span>
  );
}

/** How a subject is named, in the head and in the menu alike. */
function SubjectName({
  subject,
  groupId,
  waitsMark = true,
}: {
  readonly subject: PanelSubject;
  readonly groupId: string | undefined;
  /** Whether a Draft that waits on the reader wears their mark. */
  readonly waitsMark?: boolean;
}): ReactNode {
  switch (subject.kind) {
    case "draft":
      return groupId === undefined ? (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="inline-flex shrink-0 items-center gap-1.5">
            <StopGlyph
              label={`#${String(subject.number)}`}
              stop={subject.stop}
              waits={waitsMark && subject.waits}
            />
            <span className="shrink-0 font-medium tabular-nums text-muted-foreground">
              {`#${String(subject.number)}`}
            </span>
          </span>
          {subject.title === undefined ? null : (
            <span className="truncate font-medium text-foreground">{subject.title}</span>
          )}
        </span>
      ) : (
        <DraftName
          groupId={groupId}
          number={subject.number}
          title={subject.title}
          waits={waitsMark && subject.waits}
        />
      );
    case "main":
    case "stage":
      return <PlaceName place={subject.kind} />;
    case "elsewhere":
      return (
        <span className="flex min-w-0 items-center gap-1.5">
          <StopGlyph label={subject.address.place} stop={PLACE_STOP[subject.address.place]} />
          <span className="truncate font-medium text-foreground">{subject.address.tab}</span>
        </span>
      );
  }
}

const subjectKey = (subject: PanelSubject): string =>
  subject.kind === "draft"
    ? `draft:${String(subject.number)}`
    : subject.kind === "elsewhere"
      ? `elsewhere:${subject.address.host}`
      : subject.kind;

/**
 * The head's subject: the version shown, and a press that lists them all. While the Mate's work
 * is read it holds the name's room, so nothing moves when the name comes.
 */
export function SubjectMenu({
  subject,
  versions,
  groupId,
  onChoose,
}: {
  /** `null` while it is read. */
  readonly subject: PanelSubject | null;
  readonly versions: PanelVersions;
  readonly groupId: string | undefined;
  readonly onChoose: (subject: PanelSubject) => void;
}) {
  if (subject === null)
    return (
      <span
        aria-label={SUBJECT_WORDS.reading}
        className="flex h-8 min-w-0 items-center gap-2 px-2"
        role="status"
      >
        <Skeleton className="size-3.5" shape="pill" />
        <Skeleton className="h-3.5 w-44" />
      </span>
    );
  const listed = versions.subjects.some((each) => sameSubject(each, subject))
    ? versions.subjects
    : [subject, ...versions.subjects];
  // Another version than the one shown waits on the reader: the press wears their mark.
  const elsewhereWaits = listed.some(
    (each) => each.kind === "draft" && each.waits && !sameSubject(each, subject),
  );
  const production = versions.production;
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            aria-label={SUBJECT_WORDS.menu}
            className="min-w-0 max-w-full justify-start"
            data-panel-subject={subjectKey(subject)}
            size="sm"
            variant="ghost"
          />
        }
      >
        <SubjectName groupId={groupId} subject={subject} />
        {elsewhereWaits ? (
          <span className="sr-only">{`, another version ${SUBJECT_WORDS.waits.toLowerCase()}`}</span>
        ) : null}
        <ChevronDownIcon aria-hidden="true" className="text-muted-foreground" />
      </MenuTrigger>
      <MenuPopup align="start" sideOffset={6} width="lg">
        <MenuRadioGroup
          aria-label={SUBJECT_WORDS.menu}
          onValueChange={(key) => {
            const picked = listed.find((each) => subjectKey(each) === key);
            if (picked !== undefined) onChoose(picked);
          }}
          value={subjectKey(subject)}
        >
          {listed.map((each) => (
            <MenuRadioItem
              data-panel-subject-row={subjectKey(each)}
              key={subjectKey(each)}
              value={subjectKey(each)}
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex min-w-0 flex-1">
                  <SubjectName groupId={groupId} subject={each} />
                </span>
                {each.kind === "draft" && each.waits ? (
                  <span className="shrink-0 text-caption text-status-attention-text">
                    {SUBJECT_WORDS.waits}
                  </span>
                ) : null}
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        <MenuSeparator />
        {production === undefined ? (
          <MenuItem disabled>
            <StopGlyph label={SUBJECT_WORDS.production} stop={PLACE_STOP.production} tone="muted" />
            <span className="flex-1 text-muted-foreground">{SUBJECT_WORDS.production}</span>
            <Text render={<span />} variant="note">
              {SUBJECT_WORDS.nothingLive}
            </Text>
          </MenuItem>
        ) : (
          <MenuItem
            aria-label={`${SUBJECT_WORDS.production}: ${SUBJECT_WORDS.ownTab}`}
            data-panel-subject-row="production"
            render={<a href={production.url} rel="noopener noreferrer" target="_blank" />}
            title={SUBJECT_WORDS.ownTab}
          >
            <StopGlyph label={SUBJECT_WORDS.production} stop={PLACE_STOP.production} />
            <span className="flex-1 font-medium">{SUBJECT_WORDS.production}</span>
            <ArrowUpRightIcon aria-hidden="true" />
          </MenuItem>
        )}
      </MenuPopup>
    </Menu>
  );
}
