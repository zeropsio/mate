/**
 * The *Put it live* sheet, in the release sheet's anatomy (`WorkCardSheet`, `ProcessLine`): its
 * project over its title; who it is for, two tiles with their figures; the reader's step with the
 * press and the sheet's one other answer, *Already live elsewhere…*; then production set up and its
 * first release's steps (build, deploy, check, live), the same rows from ready to live — rings, a
 * spinner, ticks — and under the rule what goes out. Stopped, the step that stopped says why and
 * the press reads *Put it live again* in its slot; live, the address stands where the press stood.
 *
 * *Already live elsewhere…* is the second way of putting it live (`PutLiveWays`, `PutLiveElsewhere`):
 * the same confirm with its two answers and the one field the answer takes.
 */
import type {
  ProcessPress,
  ProcessReader,
  PutLiveProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { ChevronRightIcon } from "lucide-react";
import { useId, useState, type ReactNode, type Ref } from "react";

import { PUT_LIVE_WORDS } from "~/zerops/addPlace.logic";
import { ALREADY_LIVE_ELSEWHERE } from "~/zerops/placeSheet";
import type { PutLiveSheetView, PutLiveShapeChoice } from "~/zerops/putLive.logic";
import type { ElsewhereRepositories, usePutLiveSheet } from "./usePutLiveSheet";

import { Button } from "../ui/button";
import { Failure } from "../ui/failure";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { RadioCard, RadioGroup, RadioRow } from "../ui/radio-group";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Skeleton } from "../ui/skeleton";
import { Text } from "../ui/text";
import { HqProblems } from "./review/HqProblems";
import { ProcessAsk, ProcessLine, StepPress } from "./process/ProcessLine";
import type { OutsideControl } from "./project/OutsideProduction";
import { AddPlaceDialog } from "./place/AddPlaceDialog";
import { ReleaseChangeRows, WhatGoesOut } from "./review/ZeropsReleaseReview";
import { WorkCardSheet } from "./review/WorkSheet";
import type { ReviewReleaseRow } from "./review/ZeropsReviewSurface";

/** Its project over its title, which opens the project's page. */
export function ProjectTrail({
  name,
  onOpen,
}: {
  readonly name: string;
  readonly onOpen: () => void;
}) {
  return (
    <Button onClick={onOpen} size="sm" variant="ghost-muted">
      {name}
      <ChevronRightIcon aria-hidden="true" />
    </Button>
  );
}

export function PutLiveSheet({
  project,
  view,
  process,
  reader,
  shapes,
  shape,
  changes,
  seat,
  foot,
  findings,
  onShape,
  onPress,
  stepPresses,
  onStepPress,
  onElsewhere,
  onProject,
  onClose,
  headingRef,
}: {
  readonly project: string;
  readonly view: PutLiveSheetView;
  /** Its steps from the press to live (`processSteps`' `put-live`). */
  readonly process: PutLiveProcess;
  readonly reader: ProcessReader;
  /** Who production may be for, from the setup files; `undefined` while they are read. */
  readonly shapes: ReadonlyArray<PutLiveShapeChoice> | undefined;
  readonly shape: PutLiveShapeChoice["shape"] | undefined;
  /** What goes out with its first release; `undefined` while HQ's offer is read. */
  readonly changes: ReadonlyArray<ReviewReleaseRow> | undefined;
  /**
   * Under its title, where its release can be looked at (`ReleaseSeat`): Stage, or the missing
   * Stage, before it is live; Production once it is.
   */
  readonly seat?: ReactNode;
  /** Under the steps, past why the press waits: what a stop left, or its End. */
  readonly foot?: ReactNode;
  /** What HQ's review of the first release found, where it stops the release before set-up. */
  readonly findings?: Parameters<typeof HqProblems>[0]["problems"];
  readonly onShape: (shape: PutLiveShapeChoice["shape"]) => void;
  /** The press on the reader's step (`view.press`). */
  readonly onPress: () => void;
  /** Its release's failed step's way out (`failedDeployWayOut`), where it offers the reader one. */
  readonly stepPresses?: ReadonlyArray<ProcessPress> | undefined;
  readonly onStepPress?: ((press: ProcessPress) => void) | undefined;
  readonly onElsewhere: () => void;
  readonly onProject: () => void;
  readonly onClose: () => void;
  /** Its title, which takes the focus as the sheet opens, so no press lights a ring unasked. */
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
}) {
  const asked = useId();
  const { press } = view;
  // Why a held press waits stands right under it, where the eye goes when it does not answer;
  // a hold with no press of the reader's stays under the steps. Said once, either way.
  const holdAtPress = press?.held === true && view.hold !== undefined;
  const yours =
    press === undefined ? (
      stepPresses === undefined || stepPresses.length === 0 ? null : (
        <>
          {stepPresses.map((each) => (
            <StepPress key={each.act} onPress={onStepPress} press={each} />
          ))}
        </>
      )
    ) : (
      <>
        <StepPress
          onPress={press.held ? undefined : onPress}
          press={{
            act:
              press.act === "ask-to-fix"
                ? "ask-to-fix"
                : press.act === "check-again"
                  ? "try-again"
                  : "release",
            label: press.label,
            look: "primary",
          }}
        />
        {view.elsewhere ? (
          <Button onClick={onElsewhere} size="sm" variant="link">
            {ALREADY_LIVE_ELSEWHERE}…
          </Button>
        ) : null}
      </>
    );
  // A reader HQ refuses has nothing to answer before a run: the ask stands only where it is
  // theirs to answer, or answered.
  const askShown =
    (shapes === undefined || shapes.length > 0) &&
    (view.shapeOpen || shape !== undefined || view.at !== "ready");
  return (
    <WorkCardSheet
      card={
        <div className="grid min-w-0 gap-4">
          <ProcessLine
            lead={
              askShown ? (
                <ProcessAsk
                  answered={shape !== undefined || !view.shapeOpen}
                  question="Who is it for?"
                >
                  <PutLiveShapeTiles
                    disabled={!view.shapeOpen}
                    id={asked}
                    onShape={onShape}
                    shape={shape}
                    shapes={shapes}
                  />
                </ProcessAsk>
              ) : null
            }
            process={process}
            reader={reader}
            writing={press?.held === true}
            under={
              holdAtPress
                ? {
                    "put-live": (
                      <Text render={<p />} role="status" variant="remark">
                        {view.hold}
                      </Text>
                    ),
                  }
                : view.note === undefined
                  ? undefined
                  : {
                      "put-live": (
                        <Text render={<p />} variant="remark">
                          {view.note}
                        </Text>
                      ),
                    }
            }
            yours={yours}
          />
        </div>
      }
      foot={
        (view.hold === undefined || holdAtPress) &&
        foot === undefined &&
        findings === undefined ? undefined : (
          <>
            {/* What HQ's review of the first release found: the reader's step holds its ask. */}
            <HqProblems asked={view.press?.act === "ask-to-fix"} problems={findings} />
            {view.hold === undefined || holdAtPress ? null : (
              <Text render={<p />} role="status" variant="remark">
                {view.hold}
              </Text>
            )}
            {foot}
          </>
        )
      }
      headingRef={headingRef}
      onClose={onClose}
      sites={seat}
      title={view.title}
      trail={<ProjectTrail name={project} onOpen={onProject} />}
    >
      {changes === undefined || changes.length === 0 ? null : (
        <WhatGoesOut
          count={String(changes.length)}
          outcome={view.wentOut ? { kind: "released", at: undefined } : { kind: "offered" }}
        >
          <ReleaseChangeRows rows={changes} />
        </WhatGoesOut>
      )}
    </WorkCardSheet>
  );
}

/**
 * *Who is it for?*: one tile per answer the setup files give, with its figures; never picked for
 * the person. Both tiles' room is held while the files are read.
 */
export function PutLiveShapeTiles({
  shapes,
  shape,
  onShape,
  disabled,
  id,
}: {
  readonly shapes: ReadonlyArray<PutLiveShapeChoice> | undefined;
  readonly shape: PutLiveShapeChoice["shape"] | undefined;
  readonly onShape: (shape: PutLiveShapeChoice["shape"]) => void;
  readonly disabled?: boolean | undefined;
  readonly id?: string | undefined;
}) {
  if (shapes === undefined)
    return (
      <span aria-hidden="true" className="grid grid-cols-2 gap-2">
        <Skeleton className="h-16" shape="card" />
        <Skeleton className="h-16" shape="card" />
      </span>
    );
  return (
    <RadioGroup
      aria-label="Who is it for?"
      disabled={disabled}
      id={id}
      layout="row"
      onValueChange={(value) => {
        const chosen = shapes.find((choice) => choice.shape === value);
        if (chosen !== undefined) onShape(chosen.shape);
      }}
      value={shape ?? null}
    >
      {shapes.map((choice) => (
        <RadioCard key={choice.shape} title={choice.title} value={choice.shape}>
          <span className="tabular-nums">{choice.figures}</span>
        </RadioCard>
      ))}
    </RadioGroup>
  );
}

/** The two ways production comes about: Mate creates it on Zerops, or it already runs elsewhere. */
export type PutLiveWay = "zerops" | "elsewhere";

const WAY_WORDS: {
  readonly [W in PutLiveWay]: { readonly title: string; readonly meta: string };
} = {
  zerops: { title: "Mate creates it on Zerops", meta: "a new project, each release from Mate" },
  elsewhere: { title: "It already runs elsewhere", meta: "nothing is created, say where it runs" },
};

/**
 * The first answer of *Put it live*, where both ways are open (Karel 12-20: already live elsewhere
 * is another way to put it live, not an option of the first): two rows, one picked. Picking the
 * other way swaps the dialog's body under it; its frame, title and width hold.
 */
export function PutLiveWays({
  way,
  onWay,
  disabled,
}: {
  readonly way: PutLiveWay;
  readonly onWay: (way: PutLiveWay) => void;
  readonly disabled?: boolean | undefined;
}) {
  return (
    <div className="grid gap-2">
      <Text render={<p />} variant="heading">
        How does it go live?
      </Text>
      <RadioGroup
        aria-label="How does it go live?"
        disabled={disabled}
        layout="list"
        onValueChange={(value) => {
          if (value === "zerops" || value === "elsewhere") onWay(value);
        }}
        value={way}
      >
        {(["zerops", "elsewhere"] as const).map((option) => (
          <RadioRow
            key={option}
            line={WAY_WORDS[option].meta}
            lineWraps
            title={WAY_WORDS[option].title}
            value={option}
          />
        ))}
      </RadioGroup>
    </div>
  );
}

/** The two answers to *Already live elsewhere…*. */
export type ElsewhereAnswer = "outside" | "git";

/**
 * *Put it live*, its second way picked (`PutLiveWays`): something else deploys production (no
 * releases from Mate), or Mate pushes to a branch of the person's repository on every release; one
 * field, which follows the answer — where it is, optional; or which repository, from the project's
 * connected repositories where it has any, its address typed where it has none. The same dialog as
 * the first way (`AddPlaceDialog`): picking that way again returns to it; Save says it, Continue
 * goes on to the repository's token.
 */
export function PutLiveElsewhere({
  project,
  outside,
  repositories,
  addressOf,
  onBack,
  onClose,
  onContinue,
  headingRef,
}: {
  readonly project: string;
  /** Saying something else deploys it: who may, and the write; absent where the reader may not. */
  readonly outside: OutsideControl | undefined;
  /**
   * The project's repositories Mate may push to, where the reader may add a branch of one: those
   * with a remote by its address; `undefined` where the reader may not.
   */
  readonly repositories: ElsewhereRepositories | undefined;
  /** What the address typed says: an address, none, or why it is none. */
  readonly addressOf: ReturnType<typeof usePutLiveSheet>["elsewhere"]["addressOf"];
  /** Kept for the callers that open the project; the dialog names it in its title. */
  readonly onProject?: (() => void) | undefined;
  /** The first way picked again: back to Mate creating it on Zerops. */
  readonly onBack: () => void;
  readonly onClose: () => void;
  /** Goes on to the branch of the repository at `address`. */
  readonly onContinue: (address: string) => void;
  /** Its title, which takes the focus where the dialog opens on this way. */
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
}) {
  const answers: ReadonlyArray<ElsewhereAnswer> = [
    ...(outside === undefined ? [] : (["outside"] as const)),
    ...(repositories === undefined ? [] : (["git"] as const)),
  ];
  const [answer, setAnswer] = useState<ElsewhereAnswer>(answers[0] ?? "outside");
  const remotes = (repositories ?? []).flatMap((repo) =>
    repo.remote == null ? [] : [shownAddress(repo.remote.url)],
  );
  const [typed, setTyped] = useState("");
  const [repository, setRepository] = useState<string | null>(remotes[0] ?? null);
  const id = useId();
  const address = addressOf(typed);
  const saving = outside?.press.kind === "saving";
  const repositoryChosen = remotes.length > 0 ? repository : typed.trim() === "" ? null : typed;
  const held =
    answer === "outside"
      ? outside?.save === undefined || address.kind !== "ok"
      : repositoryChosen === null;
  const submit = () => {
    if (held || saving) return;
    if (answer === "outside") {
      if (address.kind === "ok") outside?.save?.({ address: address.address }, onClose);
    } else if (repositoryChosen !== null) onContinue(repositoryChosen);
  };
  return (
    <form
      className="contents"
      data-zerops-surface="put-live-elsewhere"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <AddPlaceDialog
        ask={
          <>
            <PutLiveWays
              disabled={saving}
              onWay={(way) => {
                if (way === "zerops") onBack();
              }}
              way="elsewhere"
            />
            <div className="grid min-w-0 gap-5">
              {answers.length > 1 ? (
                <div className="grid gap-2">
                  <Text render={<p />} variant="heading">
                    Who deploys it?
                  </Text>
                  <RadioGroup
                    aria-label="Who deploys it?"
                    layout="list"
                    onValueChange={(value) => {
                      if (value === "outside" || value === "git") setAnswer(value);
                    }}
                    value={answer}
                  >
                    {answers.map((option) => (
                      <RadioRow
                        key={option}
                        line={ELSEWHERE_WORDS[option].meta}
                        lineWraps
                        title={ELSEWHERE_WORDS[option].title}
                        value={option}
                      />
                    ))}
                  </RadioGroup>
                </div>
              ) : null}
              {answer === "outside" ? (
                <Field
                  id={id}
                  label={
                    <>
                      Address
                      <span className="font-normal text-muted-foreground">optional</span>
                    </>
                  }
                  said={
                    outside?.press.kind === "refused" ? (
                      <Failure cause={outside.press.words} role="alert" size="line" />
                    ) : address.kind === "invalid" ? (
                      address.why
                    ) : undefined
                  }
                >
                  <Input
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
                </Field>
              ) : (
                <Field id={id} label="Repository">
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
                </Field>
              )}
            </div>
          </>
        }
        headingRef={headingRef}
        line={PUT_LIVE_WORDS.line}
        onCancel={onClose}
        onPress={submit}
        press={{
          label: answer === "outside" ? "Save" : "Continue",
          working: answer === "outside" ? "Saving…" : "Continue",
          sending: saving,
          held,
        }}
        title={PUT_LIVE_WORDS.title(project)}
      />
    </form>
  );
}

const ELSEWHERE_WORDS: {
  readonly [A in ElsewhereAnswer]: { readonly title: string; readonly meta: string };
} = {
  outside: { title: "Something else deploys it", meta: "no releases from Mate" },
  git: { title: "Mate pushes to your repository", meta: "on every release" },
};

/** A repository's address as a person writes it: no scheme, no `.git`. */
const shownAddress = (url: string) => url.replace(/^https?:\/\//iu, "").replace(/\.git\/?$/u, "");

/** A field's label over it, and under it one line's room for what is said of it. */
function Field({
  id,
  label,
  said,
  children,
}: {
  readonly id: string;
  readonly label: ReactNode;
  readonly said?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {said === undefined ? null : (
        <Text render={<p />} variant="description">
          {said}
        </Text>
      )}
    </div>
  );
}
