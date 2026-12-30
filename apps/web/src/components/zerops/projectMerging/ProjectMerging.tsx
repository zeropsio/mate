/**
 * Who merges a project's changes and releases it, on the project's settings page: everyone working
 * on it, or only the organization's Owner and Admins and the people picked. An Owner or Admin
 * changes it with one Save; anyone else reads who merges and releases, by name: whom to ask. HQ enforces it at the merge, the release and a production's deploy asked again
 * (`not_app_merger`).
 *
 * The limit holds in Mate. Where the project's code is on GitHub and `main` there takes a push past
 * Mate (`openMains`), whoever sets the limit is told so, with what closes it, while a limit is
 * chosen. The project page's Merging row and its window (`ProjectMergingRow`, `ProjectMerging`)
 * go once that page leads here instead.
 */
import type { MergersPeople, MembersRead } from "@t3tools/client-runtime/data";
import { MERGERS_WRITERS } from "@t3tools/client-runtime/zerops/hq";
import { ArrowUpRightIcon, TriangleAlertIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { ACT_CUE_MS } from "~/zerops/act";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { SETTING_SAVING } from "~/zerops/useAppDraftSettings";
import { useMergingMembers, type AppMergers, type MergingPress } from "~/zerops/useAppMergers";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "../../ui/alert";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { Failure } from "../../ui/failure";
import { Loading } from "../../ui/loading";
import { RadioCard, RadioGroup } from "../../ui/radio-group";
import { Skeleton } from "../../ui/skeleton";
import { Spinner } from "../../ui/spinner";
import { RadioMark } from "../../settings/settingsParts";
import { PageRow, PageRows, RowSeat } from "../../settingsNext/pageRows";
import { PersonAvatar } from "../primitives";
import { SetupRow } from "../project/SetupCard";
import { ProjectDraftSettings } from "./ProjectDraftSettings";
import {
  draftPicked,
  draftSends,
  MERGING_TITLE,
  mergingDraft,
  mergingLine,
  mergingNow,
  mergingPeople,
  mergingSave,
  openMainLine,
  type MergingDraft,
  type MergingPerson,
  type OpenMain,
} from "./projectMerging.logic";
import { Text } from "~/components/ui/text";

const NONE_OPEN: ReadonlyArray<OpenMain> = [];

/**
 * The Merging row of a project page's side column: where the setting stands in one line, and
 * *Manage*, which opens the section (`ProjectMerging`); *View* for whoever only reads it, where
 * there are people to read.
 */
export function ProjectMergingRow({
  merging,
  open = NONE_OPEN,
  onManage,
}: {
  readonly merging: Pick<AppMergers, "people" | "editable"> & {
    readonly drafts: Pick<AppMergers["drafts"], "rows">;
  };
  /** The project's repositories whose `main` is open on GitHub (`openMains`). */
  readonly open?: ReadonlyArray<OpenMain> | undefined;
  readonly onManage: (from: HTMLElement) => void;
}) {
  const { people, editable, drafts } = merging;
  const hasDraftSettings = drafts.rows !== undefined;
  // Said to whoever can close it, and only where a limit stands for it to undo.
  const stillOpen = editable === true && people != null && open.length > 0;
  return (
    <SetupRow
      action={
        // Where nothing is limited the line is all a reader's section would say.
        people === undefined ||
        (!hasDraftSettings && editable === false && people === null) ? undefined : (
          <Button
            onClick={(event) => {
              onManage(event.currentTarget);
            }}
            size="sm"
            variant="secondary"
          >
            {editable === false && !hasDraftSettings ? "View merging" : "Manage merging"}
          </Button>
        )
      }
      busy={people === undefined}
      label="Merging"
      surface="project-merging-row"
    >
      <div className="flex min-h-7 min-w-0 flex-col justify-center">
        {people === undefined ? (
          <Skeleton className="h-5 w-48" />
        ) : (
          <span className="text-body text-foreground">{mergingLine(people)}</span>
        )}
        {stillOpen ? (
          <span className="text-line text-warning-foreground" data-zerops-merging-open-main="">
            {openMainLine(open)}
          </span>
        ) : null}
      </div>
    </SetupRow>
  );
}

/** The people to pick from, as the section draws them. */
export type MergingPeopleView =
  | { readonly kind: "reading" }
  | { readonly kind: "unreadable"; readonly line: string }
  | { readonly kind: "known"; readonly people: ReadonlyArray<MergingPerson> };

/** The member list as the checklist reads it; its last answer stands while it is read again. */
function mergingPeopleView(
  members: Pick<MembersRead, "fact" | "members" | "status" | "refused">,
  named: ReadonlyArray<string>,
): MergingPeopleView {
  if (members.fact.kind === "known")
    return { kind: "known", people: mergingPeople(members.members, named) };
  if (members.refused)
    return { kind: "unreadable", line: "Zerops doesn't let you see this organization's people." };
  return members.status === "failed"
    ? { kind: "unreadable", line: "Couldn't read this organization's people. Reload to try again." }
    : { kind: "reading" };
}

/** The section over the account: the organization's members, and the draft being edited. */
export function ProjectMerging({
  merging,
  open,
}: {
  readonly merging: AppMergers;
  /** The project's repositories whose `main` is open on GitHub (`openMains`). */
  readonly open?: ReadonlyArray<OpenMain> | undefined;
}) {
  const { people, drafts } = merging;
  return (
    <ProjectMergingLimit merging={merging} open={open}>
      {people === undefined || drafts.rows === undefined ? null : (
        <ProjectDraftSettings drafts={drafts} />
      )}
    </ProjectMergingLimit>
  );
}

/** The merge and release permission and its editor, shared with project Settings. */
export function ProjectMergingLimit({
  merging,
  open = NONE_OPEN,
  children,
}: {
  readonly merging: AppMergers;
  readonly open?: ReadonlyArray<OpenMain> | undefined;
  readonly children?: ReactNode;
}) {
  const members = useMergingMembers();
  // `null`: nothing edited, so the choice follows what stands.
  const [edited, setEdited] = useState<MergingDraft | null>(null);
  const { people } = merging;
  const draft = useMemo(() => edited ?? mergingDraft(people ?? null), [edited, people]);
  // Whoever stands named stays in the list while unchecked, until the save.
  const choices = useMemo(
    () => mergingPeopleView(members, [...(people ?? []), ...draft.people]),
    [draft.people, members, people],
  );
  // The cards' room: side by side, or one under the other on a phone.
  if (people === undefined)
    return <Loading className="h-19 max-sm:h-40" label="Who merges and releases" shape="area" />;
  const { save } = merging;
  return (
    <ProjectMergingView
      choices={choices}
      current={people}
      draft={draft}
      editable={save === undefined ? undefined : merging.editable}
      onDraft={setEdited}
      open={open}
      onSave={() => {
        save?.(draftSends(draft), () => {
          setEdited(null);
        });
      }}
      press={merging.press}
    >
      {children}
    </ProjectMergingView>
  );
}

/** The two answers, as cards: what each means for who merges and puts a release live. */
const MERGING_CHOICES = [
  {
    value: "everyone",
    label: "Everyone working here",
    effect: "Merges a change and puts a release live.",
  },
  { value: "limited", label: "Only people you pick", effect: "With the Owner and Admins." },
] as const;

/**
 * Who merges and releases as two choice cards, the people picked under the second, what GitHub
 * leaves open, and Save where the choice differs from what stands. Anyone but an Owner or Admin reads
 * the cards held, and who merges by name.
 */
export function ProjectMergingView({
  current,
  draft,
  choices,
  editable,
  press,
  open = NONE_OPEN,
  onDraft,
  onSave,
  children,
}: {
  /** Who merges as it stands: what Save is measured against. */
  readonly current: MergersPeople;
  readonly draft: MergingDraft;
  readonly choices: MergingPeopleView;
  /** An Owner or Admin changes it; `false` reads it; `undefined` while their role is not read. */
  readonly editable: boolean | undefined;
  readonly press: MergingPress;
  /** The project's repositories whose `main` is open on GitHub (`openMains`). */
  readonly open?: ReadonlyArray<OpenMain> | undefined;
  readonly onDraft: (draft: MergingDraft) => void;
  readonly onSave: () => void;
  readonly children?: ReactNode;
}) {
  const saving = press.kind === "saving";
  const nowMs = useSecondsNowMs(saving);
  const cue = press.kind === "saving" && nowMs - press.sinceMs >= ACT_CUE_MS;
  const reader = editable === false;
  const locked = editable !== true || saving;
  const { enabled, tooMany } = mergingSave(current, draft);
  // A reader reads what stands; whoever edits, the draft.
  const limited = reader ? current !== null : draft.limited;
  const picked = new Set(reader ? (current ?? []) : draft.people);
  const asks = !reader && (enabled || saving || press.kind === "refused" || tooMany !== undefined);
  return (
    <div className="flex min-w-0 flex-col gap-4" data-zerops-surface="project-merging">
      <RadioGroup
        aria-label={MERGING_TITLE}
        disabled={locked}
        layout="columns"
        onValueChange={(value) => {
          onDraft({ ...draft, limited: value === "limited" });
        }}
        value={limited ? "limited" : "everyone"}
      >
        {MERGING_CHOICES.map((choice) => (
          <RadioCard
            key={choice.value}
            title={
              <>
                <RadioMark on={(choice.value === "limited") === limited} />
                <span className="min-w-0 truncate">{choice.label}</span>
              </>
            }
            value={choice.value}
          >
            <span className="ps-5.5">{choice.effect}</span>
          </RadioCard>
        ))}
      </RadioGroup>
      {!limited ? null : choices.kind === "reading" ? (
        <PageRows aria-busy="true">
          <Loading count={3} label="Reading who can be picked" shape="rows" />
        </PageRows>
      ) : choices.kind === "unreadable" ? (
        <Failure cause={choices.line} size="line" />
      ) : (
        <PageRows aria-label="People who merge and release" className="max-h-112 overflow-y-auto">
          {(reader ? mergingNow(choices.people, current ?? []) : choices.people).map((person) => (
            <PageRow
              key={person.userId}
              lead={
                reader ? (
                  <PersonAvatar name={person.name} size={32} />
                ) : (
                  <RowSeat>
                    <Checkbox
                      aria-label={person.name}
                      checked={person.always || picked.has(person.userId)}
                      disabled={locked || person.always}
                      onCheckedChange={(checked) => {
                        onDraft(draftPicked(draft, person.userId, checked));
                      }}
                    />
                  </RowSeat>
                )
              }
              line={person.always ? `${person.role}, always` : person.role}
              title={person.name}
            />
          ))}
        </PageRows>
      )}
      {editable === true && draft.limited
        ? open.map((main) => <OpenMainNote key={main.repository} main={main} />)
        : null}
      {asks ? (
        <div className="flex min-h-8 items-center gap-3">
          <Button disabled={!enabled || saving} onClick={onSave} size="sm" variant="primary">
            {cue ? <Spinner size="xs" /> : null}
            {saving ? SETTING_SAVING : "Save"}
          </Button>
          {press.kind === "refused" ? (
            <Failure cause={press.words} className="min-w-0" role="alert" size="line" />
          ) : tooMany === undefined ? null : (
            <Text className="min-w-0" variant="description">
              {tooMany}
            </Text>
          )}
        </div>
      ) : null}
      {reader && choices.kind === "unreadable" && current !== null ? (
        <Text render={<p />} variant="description">
          {`${mergingLine(current)}.`}
        </Text>
      ) : null}
      {reader ? (
        <Text render={<p />} variant="note">
          {MERGERS_WRITERS}
        </Text>
      ) : null}
      {children}
    </div>
  );
}

/**
 * What a limit does not hold: a repository's `main` on GitHub, which anyone who can write to the
 * repository there can still push to (a Mate cannot: HQ alone pushes to GitHub). Says so, what
 * closes it, and leads to where that is done.
 */
function OpenMainNote({ main }: { readonly main: OpenMain }) {
  return (
    <Alert
      controlAlignment="first-line"
      data-zerops-merging-open-main=""
      icon={<TriangleAlertIcon aria-hidden="true" />}
      layout="wrap"
      variant="warning"
    >
      <AlertTitle>{openMainLine([main])}</AlertTitle>
      <AlertDescription>
        <p>
          This limit holds Merge in Mate. On GitHub, anyone who can write to{" "}
          <span className="font-mono text-foreground">{main.repository}</span> can still push to{" "}
          {main.branch}.
        </p>
        <p>{main.fix}</p>
      </AlertDescription>
      {main.rulesUrl === undefined ? null : (
        <AlertAction>
          <Button
            render={<a href={main.rulesUrl} rel="noreferrer" target="_blank" />}
            size="sm"
            variant="secondary"
          >
            Open its rules on GitHub
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        </AlertAction>
      )}
    </Alert>
  );
}
