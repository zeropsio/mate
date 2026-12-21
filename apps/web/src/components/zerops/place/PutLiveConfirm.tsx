/**
 * *Put it live*, in `AddPlaceDialog`'s slots. First its way, where more than one is offered: Mate
 * runs it on Zerops, Mate pushes to the person's repository, or something else releases it (Karel
 * 12-20 14:13: already live elsewhere is another way to put it live, not an option of the first);
 * one group, one pick, the dialog's frame kept as the pick changes. Then the one thing that way
 * asks: who it is for (two tiles, never picked for the person), the repository, or where it runs;
 * by Zerops what goes out and what it creates as bare facts; a notice where the way on is
 * elsewhere (what HQ found, no setup files, nothing to put live). Why the press waits is said once
 * (`putLiveSays`). Drawn the same by the app's sheet host and by the design pages.
 */
import { ChevronDownIcon, TriangleAlertIcon } from "lucide-react";
import { useId, useState, type ReactNode, type Ref } from "react";
import { oneOrMany } from "@t3tools/shared/listWords";

import {
  placeCreates,
  PUT_LIVE_WORDS,
  putLiveSays,
  type PutLiveWay,
} from "~/zerops/addPlace.logic";
import type { PutLiveService, PutLiveSheetView, PutLiveShapeChoice } from "~/zerops/putLive.logic";

import { Alert, AlertDescription, AlertTitle } from "../../ui/alert";
import { InlineButton } from "../../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../../ui/collapsible";
import { Fact, Facts } from "../../ui/facts";
import { Failure } from "../../ui/failure";
import { Input } from "../../ui/input";
import { RadioGroup, RadioRow } from "../../ui/radio-group";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { Text } from "../../ui/text";
import { PutLiveShapeTiles } from "../PutLiveSheet";
import type { OutsideControl } from "../project/OutsideProduction";
import { HqProblems } from "../review/HqProblems";
import { ReleaseChangeRows } from "../review/ZeropsReleaseReview";
import type { ReviewReleaseRow } from "../review/ZeropsReviewSurface";
import type { ElsewhereRepositories, usePutLiveSheet } from "../usePutLiveSheet";
import { AddPlaceDialog } from "./AddPlaceDialog";
import { PlaceField } from "./PlaceField";

type Problems = Parameters<typeof HqProblems>[0]["problems"];

const WAY_WORDS: {
  readonly [W in PutLiveWay]: { readonly title: string; readonly line: string };
} = {
  zerops: {
    title: "Mate runs it on Zerops",
    line: "A new Zerops project. Every release goes out from Mate.",
  },
  repository: {
    title: "Mate pushes to your repository",
    line: "Your own pipeline deploys it from the branch Mate pushes on every release.",
  },
  outside: {
    title: "Something else releases it",
    line: "Mate creates and releases nothing here. It shows where Production runs.",
  },
};

/** The Zerops way's line where it cannot go yet. */
const ZEROPS_UNMERGED = "Nothing is merged yet. Putting it live creates Production.";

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
  setupMissing,
  nothingMerged,
  findings,
  sending,
  way: picked,
  onWay,
  elsewhere,
  onContinue,
  onSaved,
  onDetails,
  onPress,
  onCancel,
  headingRef,
  plan,
}: {
  readonly project: string;
  readonly view: PutLiveSheetView;
  readonly shapes: ReadonlyArray<PutLiveShapeChoice> | undefined;
  readonly shape: PutLiveShapeChoice["shape"] | undefined;
  readonly onShape: (shape: PutLiveShapeChoice["shape"]) => void;
  /** What goes out with its first release; `undefined` while HQ's offer is read. */
  readonly changes: ReadonlyArray<ReviewReleaseRow> | undefined;
  readonly zeropsName: string | undefined;
  readonly creates: ReadonlyArray<PutLiveService> | undefined;
  /** Main has no setup file for Production, though changes are merged. */
  readonly setupMissing: boolean;
  /** Nothing is merged to main yet: Mate on Zerops cannot go, and nothing is picked for the person. */
  readonly nothingMerged: boolean;
  readonly findings?: Problems;
  readonly sending: boolean;
  /** The way the person picked; `undefined` until they do (Zerops stands for it where it can go). */
  readonly way: PutLiveWay | undefined;
  readonly onWay: (way: PutLiveWay) => void;
  readonly elsewhere: PutLiveElsewhereWays;
  /** Goes on to the branch of the repository at `address` (the Git form and its token). */
  readonly onContinue: (address: string) => void;
  /** Where it runs was saved: the dialog closes. */
  readonly onSaved: () => void;
  readonly onDetails?: (() => void) | undefined;
  /** The Zerops way's press (`view.press`). */
  readonly onPress: () => void;
  readonly onCancel: () => void;
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
  /**
   * Production's services with their settings (`ProductionServices`), in place of what the picked
   * answer runs and costs in words; a prototype (Karel 12-21 14:07, #1545).
   */
  readonly plan?: ReactNode;
}) {
  const id = useId();
  const { outside, repositories, addressOf } = elsewhere;
  const offered: ReadonlyArray<PutLiveWay> = view.elsewhere
    ? [
        "zerops",
        ...(repositories === undefined ? [] : (["repository"] as const)),
        ...(outside === undefined ? [] : (["outside"] as const)),
      ]
    : ["zerops"];
  const otherWays = offered.length > 1;
  const way = picked ?? (nothingMerged && otherWays ? undefined : "zerops");
  const remotes = (repositories ?? []).flatMap((repo) =>
    repo.remote == null ? [] : [shownAddress(repo.remote.url)],
  );
  const [typed, setTyped] = useState("");
  const [repository, setRepository] = useState<string | null>(remotes[0] ?? null);
  const address = addressOf(typed);
  const saving = outside?.press.kind === "saving";
  const repositoryChosen = remotes.length > 0 ? repository : typed.trim() === "" ? null : typed;
  const asks = !nothingMerged && !setupMissing && (shapes === undefined || shapes.length > 0);
  const { press } = view;
  const says =
    way === "outside" || way === "repository"
      ? ({ notice: undefined, foot: { kind: "none" } } as const)
      : putLiveSays({
          sending,
          nothingMerged,
          otherWays,
          way,
          findings: findings !== undefined && findings.length > 0,
          setupMissing,
          hold: view.hold,
          stopped: onDetails !== undefined,
        });
  // With the services listed under it, the line names only the project, its name kept whole.
  const made =
    plan === undefined || zeropsName === undefined || creates === undefined ? (
      placeCreates(zeropsName, creates)
    ) : (
      <>
        Zerops project <span className="inline-block max-w-full">{zeropsName}</span>
      </>
    );
  const chosen = shapes?.find((choice) => choice.shape === shape);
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
        way === "zerops" && asks ? (
          <div className="grid gap-2">
            <Text render={<p />} variant="heading">
              Who is it for?
            </Text>
            <PutLiveShapeTiles
              disabled={sending || !view.shapeOpen}
              onShape={onShape}
              shape={shape}
              shapes={shapes}
            />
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
      line={PUT_LIVE_WORDS.line}
      makes={
        way !== "zerops" || nothingMerged || setupMissing ? undefined : (
          <div className="grid min-w-0 gap-3">
            {/* Two rows' room, held while what goes out and what it creates are read. */}
            <Facts className="min-h-12 content-start" size="body">
              {changes === undefined || changes.length === 0 ? null : (
                <Fact label="Goes out">
                  <GoesOut changes={changes} />
                </Fact>
              )}
              {made === undefined ? null : <Fact label="Creates">{made}</Fact>}
              {made === undefined || chosen === undefined || plan !== undefined ? null : (
                <>
                  <Fact label="Runs">{chosen.runs}</Fact>
                  {chosen.needs === undefined ? null : <Fact label="Needs">{chosen.needs}</Fact>}
                  <Fact label="Costs">{chosen.costs}</Fact>
                </>
              )}
            </Facts>
            {made === undefined || chosen === undefined ? null : plan}
          </div>
        )
      }
      notice={
        says.notice === "findings" ? (
          <HqProblems asked={press?.act === "ask-to-fix"} problems={findings} />
        ) : says.notice === "setup-missing" ? (
          <Alert icon={<TriangleAlertIcon aria-hidden="true" />} surface="tint" variant="warning">
            <AlertTitle>{PUT_LIVE_WORDS.setupMissing.title}</AlertTitle>
            <AlertDescription>{PUT_LIVE_WORDS.setupMissing.line}</AlertDescription>
          </Alert>
        ) : says.notice === "nothing-merged" ? (
          <Alert surface="tint">
            <AlertTitle>{PUT_LIVE_WORDS.nothingMerged.title}</AlertTitle>
            <AlertDescription>{PUT_LIVE_WORDS.nothingMerged.line}</AlertDescription>
          </Alert>
        ) : undefined
      }
      onCancel={onCancel}
      onDetails={onDetails}
      onPress={way === "zerops" ? onPress : submitOther}
      press={
        says.notice === "nothing-merged"
          ? undefined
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
                held: way === undefined || press === undefined || press.held,
              }
      }
      title={PUT_LIVE_WORDS.title(project)}
      way={
        otherWays ? (
          <div className="grid gap-1">
            <Text render={<p />} variant="heading">
              How does it go live?
            </Text>
            <RadioGroup
              aria-label="How does it go live?"
              className="-mx-3"
              disabled={busy}
              layout="list"
              onValueChange={(value) => {
                const next = offered.find((each) => each === value);
                if (next !== undefined) onWay(next);
              }}
              value={way ?? null}
            >
              {offered.map((option) => (
                <RadioRow
                  disabled={option === "zerops" && nothingMerged}
                  key={option}
                  line={
                    option === "zerops" && nothingMerged ? ZEROPS_UNMERGED : WAY_WORDS[option].line
                  }
                  lineWraps
                  size="sm"
                  title={WAY_WORDS[option].title}
                  value={option}
                />
              ))}
            </RadioGroup>
          </div>
        ) : undefined
      }
    />
  );
}

/** What goes out, folded to its count: its changes open under it. */
function GoesOut({ changes }: { readonly changes: ReadonlyArray<ReviewReleaseRow> }) {
  const count = `${changes.length} ${oneOrMany(changes.length, "change", "changes")}`;
  return (
    <Collapsible>
      <CollapsibleTrigger render={<InlineButton tone="plain" />}>
        {count}
        <ChevronDownIcon
          aria-hidden="true"
          className="size-3.5 transition-transform duration-200 ease-out-strong in-data-panel-open:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="pt-2">
          <ReleaseChangeRows rows={changes} />
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** A repository's address as a person writes it: no scheme, no `.git`. */
const shownAddress = (url: string) => url.replace(/^https?:\/\//iu, "").replace(/\.git\/?$/u, "");
