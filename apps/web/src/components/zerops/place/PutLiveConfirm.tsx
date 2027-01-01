/**
 * *Put live*, in `AddPlaceDialog`'s slots. First its way, where more than one is offered: Mate
 * runs it on Zerops, Mate pushes to the person's repository, or something else releases it (Karel
 * 12-20 14:13: already live elsewhere is another way to put it live, not an option of the first);
 * one group, one pick, the dialog's frame kept as the pick changes. Then the one thing that way
 * asks: who it is for (two tiles, never picked for the person), the repository, or where it runs;
 * by Zerops what goes out and what it creates as bare facts; a notice where the way on is
 * elsewhere (what HQ found, the project limit), and the steps still ahead of it (nothing merged, no
 * setup) in the question's place, their first one the press. Why the press waits is said once
 * (`putLiveSays`). Drawn the same by the app's sheet host and by the design pages.
 */
import { useId, useState, type ReactNode, type Ref } from "react";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

import type { FirstMergeDoor } from "~/zerops/useFirstMerge";
import { PUT_LIVE_WORDS, putLiveSays, type PutLiveWay } from "~/zerops/addPlace.logic";
import type { SetupReread } from "~/zerops/addStage.logic";
import type { OnlineLine } from "~/zerops/productionPlan.logic";
import type { PutLiveService, PutLiveSheetView, PutLiveShapeChoice } from "~/zerops/putLive.logic";

import { InlineButton } from "../../ui/button";
import { Failure } from "../../ui/failure";
import { Input } from "../../ui/input";
import { RadioCard, RadioGroup } from "../../ui/radio-group";
import { Skeleton } from "../../ui/skeleton";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { Text } from "../../ui/text";
import type { OutsideControl } from "../project/OutsideProduction";
import { HqProblems } from "../review/HqProblems";
import { ReleaseChangeRows } from "../review/ZeropsReleaseReview";
import type { ReviewReleaseRow } from "../review/ZeropsReviewSurface";
import type { ElsewhereRepositories, usePutLiveSheet } from "../usePutLiveSheet";
import { TOP_UP, type ProjectLimitHeld } from "../ZeropsCreditForecast";
import { AddPlaceDialog } from "./AddPlaceDialog";
import { PlaceField } from "./PlaceField";
import { PublicPartsRow, type PublicRow } from "./PublicParts";
import { StepsAhead } from "./StepsAhead";
import { WhatRow, WhatRows } from "./WhatRow";

type Problems = Parameters<typeof HqProblems>[0]["problems"];

/** The two ways besides Mate running it on Zerops, each its own face of the dialog. */
const OTHER_WAYS: {
  readonly [W in Exclude<PutLiveWay, "zerops">]: { readonly title: string; readonly line: string };
} = {
  repository: {
    title: "Deploy with your own pipeline",
    line: "Mate pushes each release to a branch, and your pipeline deploys it.",
  },
  outside: {
    title: "It's already live elsewhere",
    line: "Mate shows where it runs and changes nothing there.",
  },
};

const NOTHING_KEPT: ReadonlyArray<string> = [];

/** What the press does by the other ways: say where it runs, or go on to the repository's token. */
const OTHER_PRESS = {
  outside: { label: "Save", working: "Saving…" },
  repository: { label: "Continue", working: "Continue" },
} as const;

/** The ways besides Zerops the reader may take: saying where it runs, the repositories Mate may push to. */
export interface PutLiveElsewhereWays {
  readonly outside: OutsideControl | undefined;
  readonly repositories: ElsewhereRepositories | undefined;
  /** What the address typed says: an address, none, or why it is none. */
  readonly addressOf: ReturnType<typeof usePutLiveSheet>["elsewhere"]["addressOf"];
}

export function PutLiveConfirm({
  project,
  view,
  shapes,
  shape,
  onShape,
  changes,
  zeropsName,
  creates,
  ahead,
  findings,
  limit,
  lost,
  sending,
  way: picked,
  onWay,
  elsewhere,
  onContinue,
  onSaved,
  reread,
  onDetails,
  onPress,
  onCancel,
  headingRef,
  plan,
  planOpen = false,
  publicRow,
  unreached = false,
  changed = 0,
  kept = NOTHING_KEPT,
}: {
  readonly project: string;
  readonly view: PutLiveSheetView;
  /** The answers there are; `undefined` until it is known whether there is anything to ask. */
  readonly shapes: ReadonlyArray<PutLiveShapeChoice> | undefined;
  readonly shape: PutLiveShapeChoice["shape"] | undefined;
  readonly onShape: (shape: PutLiveShapeChoice["shape"]) => void;
  /** What goes out with its first release; `undefined` while HQ's offer is read. */
  readonly changes: ReadonlyArray<ReviewReleaseRow> | undefined;
  readonly zeropsName: string | undefined;
  readonly creates: ReadonlyArray<PutLiveService> | undefined;
  /**
   * Nothing is merged yet: the steps still ahead (`useFirstMerge`) stand in the question's place,
   * and the press moves the first of them.
   */
  readonly ahead: FirstMergeDoor | undefined;
  readonly findings?: Problems;
  /** Zerops' project limit: while it stands nothing is asked, and the press is the way out. */
  readonly limit?: ProjectLimitHeld | undefined;
  /** The start's answer was lost: said, its press the person's again. */
  readonly lost?: string | undefined;
  readonly sending: boolean;
  /** The way the person picked; `undefined` until they do (Zerops stands for it where it can go). */
  readonly way: PutLiveWay | undefined;
  readonly onWay: (way: PutLiveWay) => void;
  readonly elsewhere: PutLiveElsewhereWays;
  /** Goes on to the branch of the repository at `address` (the Git form and its token). */
  readonly onContinue: (address: string) => void;
  /** Where it runs was saved: the dialog closes. */
  readonly onSaved: () => void;
  /** Reads the setup files again, where they could not be read (`setupReread`). */
  readonly reread?: SetupReread | undefined;
  readonly onDetails?: (() => void) | undefined;
  /** The Zerops way's press (`view.press`). */
  readonly onPress: () => void;
  readonly onCancel: () => void;
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
  /**
   * Production's services with their settings (`ProductionServices`), under the picked answer
   * (Karel 12-21 14:07, #1545).
   */
  readonly plan?: ReactNode;
  /** *What it runs on* stands open: a design state, or one of its services named. */
  readonly planOpen?: boolean;
  /** Which parts get a public address; none where the app's one part is it, or HQ does not say. */
  readonly publicRow?: PublicRow | undefined;
  /** No part of it gets a public address. */
  readonly unreached?: boolean | undefined;
  /** How many services the person set apart from the answer. */
  readonly changed?: number | undefined;
  /** What the answer decides for good, by kind (`keptForGood`). */
  readonly kept?: ReadonlyArray<string>;
}) {
  const id = useId();
  const { outside, repositories, addressOf } = elsewhere;
  // On its way, the other ways keep their line, off: nothing moves under the press.
  const offered: ReadonlyArray<PutLiveWay> =
    view.elsewhere || sending
      ? [
          "zerops",
          ...(repositories === undefined ? [] : (["repository"] as const)),
          ...(outside === undefined ? [] : (["outside"] as const)),
        ]
      : ["zerops"];
  const otherWays = offered.length > 1;
  const way = picked ?? "zerops";
  const remotes = (repositories ?? []).flatMap((repo) =>
    repo.remote == null ? [] : [shownAddress(repo.remote.url)],
  );
  const [runsOnOpen, setRunsOnOpen] = useState(planOpen);
  const [typed, setTyped] = useState("");
  const [repository, setRepository] = useState<string | null>(remotes[0] ?? null);
  const address = addressOf(typed);
  const saving = outside?.press.kind === "saving";
  const repositoryChosen = remotes.length > 0 ? repository : typed.trim() === "" ? null : typed;
  const found = findings !== undefined && findings.length > 0;
  const asks =
    limit === undefined &&
    ahead === undefined &&
    !found &&
    (shapes === undefined || shapes.length > 0);
  // Not known yet: its own state. No question, price or word stands that the answer would take back.
  const unread = asks && shapes === undefined;
  const only = shapes?.length === 1 ? shapes[0] : undefined;
  const { press } = view;
  const says =
    way === "outside" || way === "repository"
      ? ({ notice: undefined, foot: { kind: "none" } } as const)
      : putLiveSays({
          sending,
          ahead: ahead !== undefined,
          limit: limit !== undefined,
          findings: findings !== undefined && findings.length > 0,
          // A read on its way turns in the press itself: no line says it.
          hold: view.reading ? undefined : view.hold,
          again: reread,
          lost,
          stopped: onDetails !== undefined,
        });
  // The app's own parts can run on several servers: their number stays theirs to change.
  const several =
    shapes?.some(({ online }) =>
      online?.some(({ name, stays }) => name === "App" && stays !== false),
    ) === true;
  const priced = shapes?.find((choice) => choice.shape === shape)?.range;
  const kinds = creates === undefined ? [] : [...new Set(creates.map(({ kind }) => kind))];
  const busy = sending || saving;
  const submitOther = () => {
    if (way === "outside") {
      if (outside?.save !== undefined && address.kind === "ok")
        outside.save({ address: address.address }, onSaved);
    } else if (way === "repository" && repositoryChosen !== null) onContinue(repositoryChosen);
  };
  const otherHeld =
    way === "outside"
      ? outside?.save === undefined || address.kind !== "ok"
      : repositoryChosen === null;
  return (
    <AddPlaceDialog
      ask={
        way === "zerops" && asks && only !== undefined ? (
          <OneAnswer
            choice={only}
            onGrow={busy ? undefined : () => setRunsOnOpen(true)}
            title={PUT_LIVE_WORDS.runs(project)}
          />
        ) : way === "zerops" && unread ? (
          <AnswerRoom />
        ) : way === "zerops" && asks ? (
          <div className="grid gap-3">
            <Text render={<p />} variant="heading">
              {PUT_LIVE_WORDS.asks(project)}
            </Text>
            <ShapeCards
              label={PUT_LIVE_WORDS.asks(project)}
              disabled={sending || lost !== undefined || !view.shapeOpen}
              onShape={onShape}
              shape={shape}
              shapes={shapes ?? []}
            />
            {kept.length === 0 ? null : (
              <Text render={<p />} variant="remark">
                {PUT_LIVE_WORDS.kept(listWords(kept), several)}
              </Text>
            )}
          </div>
        ) : way === "outside" ? (
          <PlaceField
            error={
              outside?.press.kind === "refused" ? (
                <Failure cause={outside.press.words} role="alert" size="line" />
              ) : address.kind === "invalid" ? (
                address.why
              ) : undefined
            }
            id={id}
            label="Address"
            optional
          >
            <Input
              aria-describedby={`${id}-line`}
              aria-invalid={address.kind === "invalid" ? true : undefined}
              autoComplete="off"
              disabled={saving}
              id={id}
              inputMode="url"
              nativeInput
              onChange={(event) => setTyped(event.target.value)}
              placeholder="https://"
              spellCheck={false}
              value={typed}
            />
          </PlaceField>
        ) : way === "repository" ? (
          <PlaceField id={id} label="Repository">
            {remotes.length > 0 ? (
              <Select
                onValueChange={(value) => {
                  if (value !== null) setRepository(value);
                }}
                value={repository}
              >
                <SelectTrigger id={id}>
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup alignItemWithTrigger={false}>
                  {remotes.map((remote) => (
                    <SelectItem key={remote} value={remote}>
                      {remote}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            ) : (
              <Input
                autoComplete="off"
                id={id}
                nativeInput
                onChange={(event) => setTyped(event.target.value)}
                placeholder="github.com/acme/app"
                spellCheck={false}
                value={typed}
              />
            )}
          </PlaceField>
        ) : undefined
      }
      foot={says.foot}
      headingRef={headingRef}
      line={
        way !== "zerops" ? (
          OTHER_WAYS[way].line
        ) : unread ? (
          <Skeleton className="my-0.5 h-4 w-80 max-w-full" />
        ) : unreached ? (
          PUT_LIVE_WORDS.unreached
        ) : (
          PUT_LIVE_WORDS.line
        )
      }
      makes={
        way !== "zerops" || says.notice === "limit" ? undefined : ahead !== undefined ? (
          <StepsAhead steps={ahead.steps} />
        ) : (
          <WhatRows>
            <WhatRow
              // The room of both rows is held while what goes out and what it creates are read.
              held={changes === undefined}
              meta={
                changes === undefined
                  ? ""
                  : changes.length === 0
                    ? "The code on main"
                    : `All the merged code \u00b7 ${String(changes.length)} ${oneOrMany(changes.length, "change", "changes")}`
              }
              title={PUT_LIVE_WORDS.goesOut}
            >
              <div className="px-3 pt-1 pb-3">
                <ReleaseChangeRows rows={changes ?? []} />
              </div>
            </WhatRow>
            {publicRow === undefined ? null : (
              <PublicPartsRow {...publicRow} disabled={sending || lost !== undefined} />
            )}
            <WhatRow
              held={creates === undefined}
              onOpen={setRunsOnOpen}
              open={runsOnOpen}
              meta={
                changed > 0
                  ? `${String(changed)} changed`
                  : kinds.length > 3
                    ? `${String(creates?.length ?? 0)} services`
                    : kinds.join(", ")
              }
              title="What it runs on"
            >
              <div className="grid gap-1 pb-3">
                {priced === undefined ? null : (
                  <Text className="px-3 pb-2" render={<p />} variant="note">
                    {priced}
                  </Text>
                )}
                {plan}
                {zeropsName === undefined ? null : (
                  <Text className="px-3" render={<p />} variant="note">
                    In a Zerops project of its own, {zeropsName}.
                  </Text>
                )}
              </div>
            </WhatRow>
          </WhatRows>
        )
      }
      notice={
        says.notice === "findings" ? (
          <HqProblems asked={press?.act === "ask-to-fix"} problems={findings} />
        ) : says.notice === "limit" ? (
          limit?.notice
        ) : undefined
      }
      leave={
        way !== "zerops" ? "back" : ahead === undefined && limit === undefined ? "cancel" : "close"
      }
      onCancel={way === "zerops" ? onCancel : () => onWay("zerops")}
      onDetails={onDetails}
      onPress={
        way !== "zerops" ? submitOther : ahead?.press !== undefined ? ahead.press.go : onPress
      }
      press={
        way === "zerops" && says.notice === "limit"
          ? topUpPress(limit)
          : way === "zerops" && ahead !== undefined
            ? ahead.press === undefined
              ? undefined
              : {
                  label: ahead.press.label,
                  working: ahead.press.label,
                  sending: false,
                  held: false,
                }
            : way === "outside" || way === "repository"
              ? { ...OTHER_PRESS[way], sending: saving, held: otherHeld }
              : {
                  label: press?.label ?? PUT_LIVE_WORDS.press,
                  working:
                    press === undefined || press.act === "put-live"
                      ? PUT_LIVE_WORDS.working
                      : press.act === "check-again"
                        ? "Checking…"
                        : press.label,
                  sending,
                  held: press === undefined || press.held,
                  reading: view.reading ? view.hold : undefined,
                }
      }
      title={way === "zerops" ? PUT_LIVE_WORDS.title(project) : OTHER_WAYS[way].title}
      more={undefined}
      elsewhere={
        !otherWays || way !== "zerops" ? undefined : (
          <Text render={<p />} variant="remark">
            {"Another way: "}
            {offered.includes("repository") ? (
              <InlineButton disabled={busy} onClick={() => onWay("repository")}>
                deploy with your own pipeline
              </InlineButton>
            ) : null}
            {offered.length === 3 ? ", or " : null}
            {offered.includes("outside") ? (
              <InlineButton disabled={busy} onClick={() => onWay("outside")}>
                say where it already runs
              </InlineButton>
            ) : null}
            .
          </Text>
        )
      }
    />
  );
}

/** The window's press at Zerops' project limit; none where only an owner may top up. */
export const topUpPress = (limit: ProjectLimitHeld | undefined) =>
  limit?.topUp === undefined
    ? undefined
    : { label: TOP_UP, working: TOP_UP, sending: false, held: false, href: limit.topUp };

/**
 * What stays online under an answer, as a line through time each: whole, or with a gap where a
 * server's update takes it offline. Its sentence says the same in words.
 */
function Online({ lines }: { readonly lines: ReadonlyArray<OnlineLine> }) {
  return (
    <span aria-hidden="true" className="grid gap-1.5" data-put-live-online="">
      {lines.map(({ name, stays }) => (
        <span className="grid grid-cols-[4.25rem_minmax(0,1fr)] items-center" key={name}>
          <Text render={<span />} variant="note">
            {name}
          </Text>
          {/* One track under it, so a gap reads as a pause, as short as one can be seen; the track alone while it is not known. */}
          <span className="flex h-1.5 overflow-hidden rounded-full bg-foreground/12">
            {stays === undefined ? null : stays ? (
              <span className="flex-1 bg-primary" />
            ) : (
              <>
                <span className="flex-5 bg-primary" />
                <span className="w-1.5" />
                <span className="flex-3 bg-primary" />
              </>
            )}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * Where the answer will stand, until it is known whether there is anything to ask: the room of the
 * shorter one (`OneAnswer`), so the window grows once at most and never shrinks.
 */
function AnswerRoom() {
  return (
    <div aria-hidden="true" className="grid gap-1.5" data-put-live-unread="">
      <div className="flex h-5 items-center justify-between gap-x-4">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-4 w-28" />
      </div>
      <div className="grid">
        <Skeleton className="my-0.5 h-4 w-full" />
        <Skeleton className="my-0.5 h-4 w-2/5" />
      </div>
    </div>
  );
}

/** The one way it can run, so nothing is asked: what it means for its people, and what it costs. */
function OneAnswer({
  title,
  choice,
  onGrow,
}: {
  readonly title: string;
  readonly choice: PutLiveShapeChoice;
  /** Opens what it runs on, where its servers are set. */
  readonly onGrow: (() => void) | undefined;
}) {
  return (
    <div className="grid gap-1.5" data-put-live-one="">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <Text render={<p />} variant="heading">
          {title}
        </Text>
        <span className="text-body font-semibold tabular-nums">{choice.monthly}</span>
      </div>
      <Text render={<p />} variant="description">
        {choice.figures}
        {choice.grows !== true ? null : (
          <>
            {" To keep it online, "}
            <InlineButton disabled={onGrow === undefined} onClick={onGrow}>
              give it more servers
            </InlineButton>
            .
          </>
        )}
      </Text>
    </div>
  );
}

/** *How should it run?*: two cards side by side, each with what it buys and what it costs a month. */
function ShapeCards({
  label,
  shapes,
  shape,
  onShape,
  disabled,
}: {
  readonly label: string;
  readonly shapes: ReadonlyArray<PutLiveShapeChoice>;
  readonly shape: PutLiveShapeChoice["shape"] | undefined;
  readonly onShape: (shape: PutLiveShapeChoice["shape"]) => void;
  readonly disabled: boolean;
}) {
  return (
    <RadioGroup
      aria-label={label}
      disabled={disabled}
      layout="columns"
      onValueChange={(value) => {
        const chosen = shapes.find((choice) => choice.shape === value);
        if (chosen !== undefined) onShape(chosen.shape);
      }}
      value={shape ?? null}
    >
      {shapes.map((choice) => {
        return (
          <RadioCard
            key={choice.shape}
            title={
              <>
                {choice.title}
                <span className="ml-auto text-body font-semibold tabular-nums sm:hidden">
                  {choice.monthly}
                </span>
              </>
            }
            value={choice.shape}
          >
            <span className="grid gap-3 pt-1 text-line max-sm:text-body">
              {choice.online === undefined ? (
                <span aria-hidden="true" className="block h-10.5" />
              ) : (
                <Online lines={choice.online} />
              )}
              <span className="text-pretty sm:min-h-20">{choice.figures}</span>
              <span className="flex min-h-5 items-center text-body font-semibold text-foreground tabular-nums max-sm:hidden">
                {choice.monthly}
              </span>
            </span>
          </RadioCard>
        );
      })}
    </RadioGroup>
  );
}

/** A repository's address as a person writes it: no scheme, no `.git`. */
const shownAddress = (url: string) => url.replace(/^https?:\/\//iu, "").replace(/\.git\/?$/u, "");
