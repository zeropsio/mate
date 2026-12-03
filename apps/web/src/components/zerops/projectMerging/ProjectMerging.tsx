import type { MergersPeople, MembersRead } from "@t3tools/client-runtime/data";
import type { ApplicationLadder } from "@t3tools/client-runtime/zerops";
import { MERGERS_WRITERS } from "@t3tools/client-runtime/zerops/hq";
import { TriangleAlertIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { RadioGroup, RadioRow } from "~/components/ui/radio-group";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import {
  Sheet,
  SheetClose,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "~/components/ui/sheet";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useMergingMembers, type AppMergers } from "~/zerops/useAppMergers";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";

import { PAGE_GROUP } from "../project/pageLayout";
import { ProjectAutomaticSteps, ProjectDraftModes } from "./ProjectDraftModes";
import {
  finishMergingPicks,
  mergingLine,
  mergingNow,
  mergingPeople,
  mergingPicksFailure,
  pickMerger,
  whoDecidesChoice,
  type MergingPerson,
  type OpenMain,
} from "./projectMerging.logic";

const NONE_OPEN: ReadonlyArray<OpenMain> = [];

type MergingMembers = Pick<MembersRead, "fact" | "members" | "status" | "refused">;
type MergingPeopleView =
  | { readonly kind: "reading" }
  | { readonly kind: "unreadable"; readonly line: string }
  | { readonly kind: "known"; readonly people: ReadonlyArray<MergingPerson> };

function mergingPeopleView(
  members: MergingMembers,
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

export function ProjectMerging({
  merging,
  open,
  ladder,
}: {
  readonly merging: AppMergers;
  readonly ladder?: ApplicationLadder | undefined;
  readonly open?: ReadonlyArray<OpenMain> | undefined;
}) {
  const members = useMergingMembers();
  const nameOf = useHqPersonNames(useZeropsSessionOptional()?.activeOrganization?.id);
  if (merging.people === undefined) return <Skeleton className="h-16 w-full" />;
  return (
    <ProjectMergingView
      current={merging.people}
      editable={merging.editable}
      apply={merging.apply}
      press={merging.press}
      modes={merging.modes}
      members={members}
      nameOf={nameOf}
      open={open}
      ladder={ladder}
    />
  );
}

interface ProjectMergingViewProps extends Pick<
  AppMergers,
  "apply" | "editable" | "press" | "modes"
> {
  readonly current: MergersPeople;
  readonly members: MergingMembers;
  readonly nameOf: (id: string) => string | undefined;
  readonly ladder?: ApplicationLadder | undefined;
  /** The project's repositories whose main is open on GitHub. */
  readonly open?: ReadonlyArray<OpenMain> | undefined;
}

export function ProjectMergingView({
  modes,
  open = NONE_OPEN,
  ladder,
  nameOf,
  ...policy
}: ProjectMergingViewProps) {
  const projectHeading = useId();
  const automatic = modes.rows?.switch;
  const setBy = automatic?.setBy === undefined ? undefined : nameOf(automatic.setBy);
  return (
    <div className="grid min-w-0 gap-6" data-zerops-surface="project-merging">
      <section aria-labelledby={projectHeading} className={PAGE_GROUP}>
        <SectionHeader id={projectHeading} level={3} size="panel" title="For the project" />
        <List edges>
          <WhoDecides {...policy} open={open} />
          {automatic === undefined ? null : (
            <ProjectAutomaticSteps automatic={automatic} controls={modes.controls} setBy={setBy} />
          )}
        </List>
      </section>
      {modes.rows === undefined ? null : (
        <ProjectDraftModes
          controls={modes.controls}
          ladder={ladder}
          mergers={policy.current}
          modes={modes.rows}
          nameOf={nameOf}
          setBy={setBy}
        />
      )}
    </div>
  );
}

function WhoDecides({
  current,
  members,
  editable,
  press,
  apply,
  open,
}: Omit<ProjectMergingViewProps, "modes" | "nameOf" | "ladder" | "open"> & {
  readonly open: ReadonlyArray<OpenMain>;
}) {
  const heading = useId();
  const [picked, setPicked] = useState<ReadonlyArray<string> | null>(null);
  const choices = useMemo(
    () => mergingPeopleView(members, [...(current ?? []), ...(picked ?? [])]),
    [current, members, picked],
  );
  if (editable === false) {
    return (
      <div>
        <Row
          size="sm"
          title="Who decides"
          line={`${mergingLine(current)}. ${MERGERS_WRITERS}`}
          lineWraps
        />
        {current === null ? null : <MergingRead choices={choices} current={current} />}
      </div>
    );
  }
  const applying = press.kind === "applying";
  const locked = editable !== true || apply === undefined || applying;
  const pickerOpen = picked !== null && editable === true;
  const picksFailure = picked === null ? undefined : mergingPicksFailure(picked);
  return (
    <div>
      <Row
        control={
          current === null ? undefined : (
            <Button
              disabled={locked}
              onClick={() => setPicked(current)}
              size="sm"
              variant="secondary"
            >
              Edit people
            </Button>
          )
        }
        controlStays
        line="Who can merge changes and release to production."
        lineWraps
        size="sm"
        title={<span id={heading}>Who decides</span>}
      />
      <RadioGroup
        aria-labelledby={heading}
        disabled={locked}
        layout="list"
        onValueChange={(value) => {
          const choice = whoDecidesChoice(current, value);
          if (choice.kind === "apply") void apply?.(choice.people);
          if (choice.kind === "pick") setPicked([]);
        }}
        value={current === null ? "everyone" : "limited"}
      >
        <RadioRow title="Everyone working on this project" value="everyone" />
        <RadioRow
          line={
            current === null
              ? undefined
              : current.length === 0
                ? "No additional people selected."
                : `${String(current.length)} ${current.length === 1 ? "person" : "people"} selected.`
          }
          title="Only the Owner, Admins and people you pick"
          value="limited"
        />
      </RadioGroup>
      {applying && !pickerOpen ? (
        <Text className="px-3 pb-2.5" render={<p />} role="status" variant="note">
          Applying…
        </Text>
      ) : null}
      {press.kind === "refused" && (press.choice === "everyone" || !pickerOpen) ? (
        <Failure cause={press.words} className="mx-3 mb-2.5" role="alert" size="line" />
      ) : null}
      {current !== null && editable === true && open.length > 0 ? (
        <div className="grid gap-2 px-3 pb-2.5">
          {open.map((main) => (
            <OpenMainNote key={main.repository} main={main} />
          ))}
        </div>
      ) : null}
      <Sheet
        open={pickerOpen}
        onOpenChange={(next) => {
          if (!next && !applying) setPicked(null);
        }}
      >
        <SheetPopup showCloseButton={!applying} variant="inset">
          <SheetHeader>
            <SheetTitle>Who can merge and release</SheetTitle>
            <SheetDescription>
              The Owner and Admins are always included. Pick any other people who can decide.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel>
            {picked === null ? null : (
              <MergingChecklist
                applying={applying}
                choices={choices}
                picked={picked}
                onPick={(userId, checked) => setPicked(pickMerger(picked, userId, checked))}
              />
            )}
            {open.map((main) => (
              <OpenMainNote key={main.repository} main={main} />
            ))}
            {picksFailure === undefined ? null : (
              <Text render={<p />} variant="error">
                {picksFailure}
              </Text>
            )}
            {press.kind === "refused" && press.choice === "limited" ? (
              <Failure cause={press.words} role="alert" size="line" />
            ) : null}
          </SheetPanel>
          <SheetFooter>
            <SheetClose disabled={applying} render={<Button size="sm" variant="secondary" />}>
              Cancel
            </SheetClose>
            <Button
              disabled={locked || picksFailure !== undefined}
              onClick={() => {
                if (picked !== null && apply !== undefined)
                  void finishMergingPicks(current, picked, apply, () => setPicked(null));
              }}
              size="sm"
            >
              {applying ? "Applying…" : "Done"}
            </Button>
          </SheetFooter>
        </SheetPopup>
      </Sheet>
    </div>
  );
}

function MergingChecklist({
  applying,
  choices,
  picked,
  onPick,
}: {
  readonly applying: boolean;
  readonly choices: MergingPeopleView;
  readonly picked: ReadonlyArray<string>;
  readonly onPick: (userId: string, checked: boolean) => void;
}) {
  if (choices.kind === "reading") return <MergingPeopleLoading />;
  if (choices.kind === "unreadable") return <Failure cause={choices.line} size="line" />;
  return (
    <List edges render={<ul aria-label="People who can merge and release" />}>
      {choices.people.map((person) => (
        <li key={person.userId}>
          <Row
            lead={
              <Checkbox
                aria-label={person.name}
                checked={person.always || picked.includes(person.userId)}
                disabled={applying || person.always}
                onCheckedChange={(checked) => onPick(person.userId, checked)}
              />
            }
            line={person.always ? `${person.role} · Always included` : person.role}
            pressable={!applying && !person.always}
            render={<label />}
            size="sm"
            title={person.name}
          />
        </li>
      ))}
    </List>
  );
}

function MergingPeopleLoading() {
  return (
    <div aria-busy="true" className="flex flex-col gap-2 px-3 py-2.5">
      <Skeleton className="h-5 w-56 max-w-full" />
      <Skeleton className="h-5 w-48 max-w-full" />
    </div>
  );
}

function MergingRead({
  current,
  choices,
}: {
  readonly current: ReadonlyArray<string>;
  readonly choices: MergingPeopleView;
}) {
  if (choices.kind === "reading") return <MergingPeopleLoading />;
  if (choices.kind === "unreadable")
    return <Failure cause={choices.line} className="mx-3 mb-2.5" size="line" />;
  return (
    <List render={<ul aria-label="People who can merge and release" />}>
      {mergingNow(choices.people, current).map((person) => (
        <Row key={person.userId} line={person.role} render={<li />} size="sm" title={person.name} />
      ))}
    </List>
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
