/**
 * A design's history: its sittings with a picture of what each left, under the sign in the canvas's
 * corner; and, while one is looked at, the line over the canvas that says so and brings it back.
 */
import { sittingWords } from "@t3tools/client-runtime/zerops/designSitting";
import { changeWords } from "@t3tools/shared/design/changed";
import { designFileKind } from "@t3tools/shared/design/format";
import { readScreen } from "@t3tools/shared/design/tree";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";
import { useEffect, useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { ChevronLeftIcon } from "lucide-react";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Row } from "~/components/ui/row";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { useNearViewport } from "~/hooks/useNearViewport";

import type { DesignSource } from "../source";
import { assetUrlOf, composeLibraryOf, designScreens } from "./designFiles";
import type { DesignHistoryRead } from "./designData";
import { ScreenPicture } from "./ScreenPicture";

type Sitting = Extract<DesignHistoryRead, { readonly state: "known" }>["sittings"][number];

export function DesignPastList(props: {
  readonly history: DesignHistoryRead;
  /** The one looked at; null: the design as it is. */
  readonly shown: string | null;
  readonly now: number;
  /** The library its components draw from. */
  readonly library: DesignSource["library"];
  readonly readPast: (id: string) => Promise<DesignSource>;
  readonly onLook: (sitting: Sitting | null) => void;
}) {
  const { history } = props;
  if (history.state === "reading")
    return <Loading count={2} label="The design's history" shape="rows" />;
  if (history.state === "failed")
    return <Failure cause="The design's history could not be read." details={history.message} />;
  if (history.sittings.length === 0) return null;
  // The newest that stands is the design as it is.
  const newest = history.sittings.find((sitting) => sitting.beside !== true)?.id;
  return (
    <section className="flex flex-col gap-1 pt-2">
      <Text render={<h4 />} variant="label">
        History
      </Text>
      <div className="-mx-2.5 flex max-h-88 flex-col overflow-y-auto">
        {history.sittings.map((sitting, at) => {
          const isNow = sitting.id === newest;
          return (
            <SittingRow
              before={
                history.sittings.slice(at + 1).find((earlier) => earlier.beside !== true)?.id ??
                null
              }
              isNow={isNow}
              key={sitting.id}
              library={props.library}
              now={props.now}
              onLook={() => props.onLook(isNow ? null : sitting)}
              picked={props.shown === null ? isNow : sitting.id === props.shown}
              readPast={props.readPast}
              sitting={sitting}
            />
          );
        })}
      </div>
    </section>
  );
}

/** The design as it was after `id`, read once `near`: a long history reads what is looked at. */
function useStateOf(
  id: string | null,
  near: boolean,
  readPast: (id: string) => Promise<DesignSource>,
): DesignSource | null {
  const [read, setRead] = useState<{ readonly id: string; readonly source: DesignSource } | null>(
    null,
  );
  useEffect(() => {
    if (!near || id === null) return;
    let current = true;
    readPast(id).then(
      (source) => {
        if (current) setRead({ id, source });
      },
      // Its row stands without one: pressed, it is asked again and says why it could not.
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [id, near, readPast]);
  return read !== null && read.id === id ? read.source : null;
}

const textsOf = (source: DesignSource) =>
  new Map([...source.files].map(([file, { text }]) => [file, text]));

/** One sitting: what it changed against the one before it, who drew, and what it left. */
function SittingRow(props: {
  readonly sitting: Sitting;
  /** The sitting before it that stands; null for the first, which changed nothing: it began. */
  readonly before: string | null;
  readonly isNow: boolean;
  readonly picked: boolean;
  readonly now: number;
  readonly library: DesignSource["library"];
  readonly readPast: (id: string) => Promise<DesignSource>;
  readonly onLook: () => void;
}) {
  const { sitting, before, readPast } = props;
  const { ref, near } = useNearViewport<HTMLSpanElement>();
  const left = useStateOf(sitting.id, near, readPast);
  const found = useStateOf(before, near && sitting.back === undefined, readPast);
  const changed = useMemo(
    () =>
      left === null || found === null
        ? null
        : changeWords(textsOf(found), textsOf(left), sitting.files, sitting.names),
    [found, left, sitting.files, sitting.names],
  );
  const where = sittingWords(sitting, props.now);
  const line = [
    listWords(sitting.by.map(({ name }) => name)),
    // Its screens, once the title says what was changed in them and does not name them itself.
    ...(changed !== null &&
    !changed.includes(where) &&
    sitting.files.some((file) => designFileKind(file) === "screen")
      ? [where]
      : []),
    ...(sitting.beside === true ? ["set aside"] : []),
  ].join(" · ");
  return (
    <Row
      lead={
        <PictureFrame className="h-8 w-13" size="control">
          <span className="block size-full" ref={ref}>
            <SittingPicture files={sitting.files} library={props.library} source={left} />
          </span>
        </PictureFrame>
      }
      line={line}
      meta={props.isNow ? "Now" : agoWords(sitting.at, props.now, { style: "compact" })}
      onClick={props.onLook}
      picked={props.picked}
      pressable
      render={<button type="button" />}
      thumbnail
      title={sitting.back === undefined ? (changed ?? where) : where}
    />
  );
}

/** What a sitting left, small: the first screen it touched, else the design's first. */
function SittingPicture(props: {
  readonly source: DesignSource | null;
  readonly files: ReadonlyArray<string>;
  readonly library: DesignSource["library"];
}) {
  const { source } = props;
  const files = source?.files;
  const design = useMemo(() => (files === undefined ? null : designScreens(files)), [files]);
  const library = useMemo(() => composeLibraryOf(props.library ?? undefined), [props.library]);
  const assets = source?.assets;
  const assetUrl = useMemo(() => assetUrlOf(assets ?? NO_ASSETS), [assets]);
  const screen =
    props.files.find((file) => designFileKind(file) === "screen" && files?.has(file) === true) ??
    design?.screens[0];
  const text = screen === undefined ? undefined : files?.get(screen)?.text;
  return design === null || text === undefined ? null : (
    <ScreenPicture
      assetUrl={assetUrl}
      className="size-full"
      design={design.page}
      library={library}
      text={text}
      title={readScreen(text).head.title}
    />
  );
}

const NO_ASSETS: DesignSource["assets"] = new Map();

/** Over a canvas that shows the design as it was. */
export function PastLine(props: {
  readonly at: string;
  readonly now: number;
  /** Still being read or drawn: what stood before is under the line meanwhile. */
  readonly reading: boolean;
  /** Why it is not read yet, where its Mate is not there: "Opal is restarting". */
  readonly waitsFor?: string | undefined;
  /** Whose work since then goes with it, as it is brought back. */
  readonly since?: ReadonlyArray<string> | undefined;
  /** How many notes are on pages it did not have yet. */
  readonly notesWithoutPage?: number | undefined;
  /** Back to now was pressed: the design is about to stand in its place. */
  readonly leaving: boolean;
  /** Absent for a person who may only look. */
  readonly onBringBack?: (() => Promise<string | null>) | undefined;
  readonly onNow: () => void;
}) {
  const [going, setGoing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { onBringBack, since = [], notesWithoutPage = 0 } = props;
  const said =
    onBringBack === undefined
      ? []
      : [
          ...(since.length === 0
            ? []
            : [`Bring back also undoes what ${listWords(since)} did since`]),
          ...(notesWithoutPage === 0
            ? []
            : [
                oneOrMany(
                  notesWithoutPage,
                  "A note is on a page it didn't have yet, and stays on the canvas without it",
                  `${String(notesWithoutPage)} notes are on pages it didn't have yet, and stay on the canvas without them`,
                ),
              ]),
        ];
  return (
    <div className="flex flex-col items-center gap-2">
      <Toolbar aria-label="The design as it was" size="stage">
        <span className="flex items-center gap-1.5 ps-2 pe-1 text-caption whitespace-nowrap text-foreground">
          {props.reading || props.leaving ? <Spinner size="xs" /> : null}
          {props.reading && props.waitsFor !== undefined
            ? `${props.waitsFor}. It opens right after.`
            : `${props.reading ? "Reading it as it was" : "As it was"} ${agoWords(props.at, props.now, { style: "sentence" })}`}
        </span>
        {onBringBack === undefined ? null : (
          <Button
            aria-busy={going}
            disabled={going || props.reading || props.leaving}
            onClick={() => {
              setGoing(true);
              setFailure(null);
              void onBringBack().then((why) => {
                setGoing(false);
                setFailure(why);
              });
            }}
            size="sm"
            variant="secondary"
          >
            {going ? <Spinner size="xs" /> : null}
            Bring back
          </Button>
        )}
        <Button disabled={props.leaving} onClick={props.onNow} size="sm" variant="ghost-muted">
          <ChevronLeftIcon aria-hidden="true" />
          Back to now
        </Button>
      </Toolbar>
      {said.length === 0 ? null : (
        <Card variant="float">
          <div className="flex flex-col px-3 py-1.5">
            {said.map((words) => (
              <Text key={words} variant="note">
                {words}
              </Text>
            ))}
          </div>
        </Card>
      )}
      {failure === null ? null : <Failure cause={failure} />}
    </div>
  );
}
