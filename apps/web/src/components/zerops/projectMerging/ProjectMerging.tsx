/**
 * Who merges a project's changes and releases it, on the project's page: the Merging row of its
 * side column, whose line says where the setting stands, and the dialog its *Manage* opens —
 * everyone working on it, or only the organization's Owner and Admins and the people picked. An
 * Owner or Admin changes it with one Save; anyone else reads who merges and releases, by name:
 * whom to ask. HQ enforces it at the merge, the release and a production's deploy asked again
 * (`not_app_merger`).
 *
 * The limit holds in Mate. Where the project's code is on GitHub and `main` there takes a push past
 * Mate (`openMains`), whoever sets the limit is told so, with what closes it: on the row under its
 * line, and in the section while a limit is chosen.
 */
import type { MergersPeople, MembersRead } from "@t3tools/client-runtime/data";
import type { ApplicationLadder } from "@t3tools/client-runtime/zerops";
import { MERGERS_WRITERS } from "@t3tools/client-runtime/zerops/hq";
import { TriangleAlertIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useMergingMembers, type AppMergers, type MergingPress } from "~/zerops/useAppMergers";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "../../ui/alert";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { Failure } from "../../ui/failure";
import { Label } from "../../ui/label";
import { Radio, RadioGroup } from "../../ui/radio-group";
import { Skeleton } from "../../ui/skeleton";
import { SetupRow } from "../project/SetupCard";
import { ProjectDraftModes } from "./ProjectDraftModes";
import {
  draftPicked,
  draftSends,
  MERGING_TITLE,
  mergingDraft,
  everyoneLine,
  mergingLine,
  mergingNow,
  mergingPeople,
  mergingSave,
  OPEN_MAIN_LINE,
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
  builders,
  onManage,
}: {
  readonly merging: Pick<AppMergers, "people" | "editable"> & {
    readonly modes: Pick<AppMergers["modes"], "rows">;
  };
  /** The project's repositories whose `main` is open on GitHub (`openMains`). */
  readonly open?: ReadonlyArray<OpenMain> | undefined;
  /** How many people work in the project (`buildersCount`); none while it is not read. */
  readonly builders?: number | null | undefined;
  readonly onManage: (from: HTMLElement) => void;
}) {
  const { people, editable, modes } = merging;
  const hasDraftModes = modes.rows !== undefined;
  const everyone = everyoneLine(people, builders);
  // Said to whoever can close it, and only where a limit stands for it to undo.
  const stillOpen = editable === true && people != null && open.length > 0;
  return (
    <SetupRow
      action={
        // Where nothing is limited the line is all a reader's section would say.
        people === undefined ||
        (!hasDraftModes && editable === false && people === null) ? undefined : (
          <Button
            onClick={(event) => {
              onManage(event.currentTarget);
            }}
            size="sm"
            variant="secondary"
          >
            {editable === false && !hasDraftModes ? "View merging" : "Manage merging"}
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
        {everyone === undefined ? null : (
          <Text variant="remark" data-zerops-merging-everyone="">
            {everyone}
          </Text>
        )}
        {stillOpen ? (
          <span className="text-line text-warning-foreground" data-zerops-merging-open-main="">
            {OPEN_MAIN_LINE}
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
  ladder,
}: {
  readonly merging: AppMergers;
  readonly ladder?: ApplicationLadder | undefined;
  /** The project's repositories whose `main` is open on GitHub (`openMains`). */
  readonly open?: ReadonlyArray<OpenMain> | undefined;
}) {
  const nameOf = useHqPersonNames(useZeropsSessionOptional()?.activeOrganization?.id);
  const { people, modes } = merging;
  return (
    <ProjectMergingLimit merging={merging} open={open}>
      {people === undefined || modes.rows === undefined ? null : (
        <ProjectDraftModes
          controls={modes.controls}
          ladder={ladder}
          mergers={people}
          modes={modes.rows}
          nameOf={nameOf}
        />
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
  if (people === undefined) return <Skeleton className="h-16 w-full" />;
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

/** What merging and releasing do, and when limiting them helps. */
const MERGING_IS =
  "Merging adds a change to the project, and releasing puts it live. Limit this when not everyone working here should decide what goes live.";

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
  if (editable === false)
    return (
      <MergingRead choices={choices} current={current}>
        {children}
      </MergingRead>
    );
  const locked = editable !== true || saving;
  const { enabled, tooMany } = mergingSave(current, draft);
  const picked = new Set(draft.people);
  return (
    <div className="flex flex-col gap-4" data-zerops-surface="project-merging">
      <Text render={<p />} variant="description">
        {MERGING_IS}
      </Text>
      <RadioGroup
        aria-label={MERGING_TITLE}
        disabled={locked}
        onValueChange={(value) => {
          onDraft({ ...draft, limited: value === "limited" });
        }}
        value={draft.limited ? "limited" : "everyone"}
      >
        <Label>
          <Radio value="everyone" />
          Everyone working on this project
        </Label>
        <Label>
          <Radio value="limited" />
          Only the Owner, Admins and people you pick
        </Label>
      </RadioGroup>
      {!draft.limited ? null : choices.kind === "reading" ? (
        <div aria-busy="true" className="flex flex-col gap-2 ps-6">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-5 w-52" />
        </div>
      ) : choices.kind === "unreadable" ? (
        <Failure cause={choices.line} className="ms-6" size="line" />
      ) : (
        <ul
          aria-label="People who merge and release"
          className="flex max-h-80 flex-col overflow-y-auto ps-6"
        >
          {choices.people.map((person) => (
            <li className="flex min-h-8 min-w-0 items-center gap-2" key={person.userId}>
              <Label>
                <Checkbox
                  checked={person.always || picked.has(person.userId)}
                  disabled={locked || person.always}
                  onCheckedChange={(checked) => {
                    onDraft(draftPicked(draft, person.userId, checked));
                  }}
                />
                {person.name}
              </Label>
              <Text className="min-w-0" truncate variant="description">
                {person.always ? `${person.role} · always` : person.role}
              </Text>
            </li>
          ))}
        </ul>
      )}
      {editable === true && draft.limited
        ? open.map((main) => <OpenMainNote key={main.repository} main={main} />)
        : null}
      {editable === true ? (
        <div className="flex min-h-7 items-center gap-3">
          <Button disabled={!enabled || saving} onClick={onSave} size="sm" variant="primary">
            {saving ? "Saving…" : "Save"}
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
      variant="warning"
    >
      <AlertTitle>GitHub's main is still open</AlertTitle>
      <AlertDescription>
        <p>
          This limit holds Merge in Mate. On GitHub, anyone who can write to{" "}
          <span className="font-mono text-foreground">{main.repository}</span> can still push to its
          main.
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
          </Button>
        </AlertAction>
      )}
    </Alert>
  );
}

/**
 * The section as anyone but an Owner or Admin reads it: who merges and releases here, by name, and
 * who changes that. Nothing to press.
 */
function MergingRead({
  current,
  choices,
  children,
}: {
  readonly current: MergersPeople;
  readonly choices: MergingPeopleView;
  readonly children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3" data-zerops-surface="project-merging">
      <p className="text-body text-foreground">
        {current === null
          ? "Everyone working on this project can merge and release."
          : choices.kind === "unreadable"
            ? `${mergingLine(current)}.`
            : "Only these people merge and release here."}
      </p>
      {current === null ? null : choices.kind === "reading" ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-5 w-48" />
        </div>
      ) : choices.kind === "unreadable" ? (
        <Text render={<p />} variant="description">
          {choices.line}
        </Text>
      ) : (
        <ul
          aria-label="People who merge and release"
          className="flex max-h-80 flex-col overflow-y-auto"
        >
          {mergingNow(choices.people, current).map((person) => (
            <li className="flex min-h-7 min-w-0 items-center gap-2" key={person.userId}>
              <Text variant="heading">{person.name}</Text>
              <Text className="min-w-0" truncate variant="description">
                {person.role}
              </Text>
            </li>
          ))}
        </ul>
      )}
      <Text render={<p />} variant="description">
        {MERGERS_WRITERS}
      </Text>
      {children}
    </div>
  );
}
