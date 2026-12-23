/**
 * A design's history: its sittings with a picture of what each left, under the sign in the canvas's
 * corner; and, while one is looked at, the line over the canvas that says so and brings it back.
 */
import { sittingWords } from "@t3tools/client-runtime/zerops/designSitting";
import { designFileKind } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";
import { listWords } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";
import { useMemo, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Row } from "~/components/ui/row";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";

import { screenNameIn } from "../screenName";
import type { DesignSource } from "../source";
import { assetUrlOf, composeLibraryOf, designScreens } from "./designFiles";
import type { DesignHistoryRead } from "./designData";
import { ScreenPicture } from "./ScreenPicture";

type Sitting = Extract<DesignHistoryRead, { readonly state: "known" }>["sittings"][number];

export function DesignPastList(props: {
  readonly history: DesignHistoryRead;
  /** The files as they stand now, for their screens' names. */
  readonly files: ReadonlyMap<string, DesignText>;
  /** The one looked at; null: the design as it is. */
  readonly shown: string | null;
  readonly now: number;
  readonly picture: (sitting: Sitting) => ReactNode;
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
        {history.sittings.map((sitting) => {
          const isNow = sitting.id === newest;
          const names = listWords(sitting.by.map(({ name }) => name));
          return (
            <Row
              key={sitting.id}
              lead={
                <PictureFrame className="h-8 w-13" size="control">
                  {props.picture(sitting)}
                </PictureFrame>
              }
              line={sitting.beside === true ? `${names} · set aside` : names}
              meta={isNow ? "Now" : agoWords(sitting.at, props.now, { style: "compact" })}
              onClick={() => props.onLook(isNow ? null : sitting)}
              picked={props.shown === null ? isNow : sitting.id === props.shown}
              pressable
              thumbnail
              render={<button type="button" />}
              title={sittingWords(sitting.files, (screen) => screenNameIn(props.files, screen))}
            />
          );
        })}
      </div>
    </section>
  );
}

/** What a sitting left, small: the first screen it touched, else the design's first. */
export function SittingPicture(props: {
  readonly source: DesignSource | null;
  readonly files: ReadonlyArray<string>;
}) {
  const { source } = props;
  const files = source?.files;
  const design = useMemo(() => (files === undefined ? null : designScreens(files)), [files]);
  const library = useMemo(() => composeLibraryOf(source?.library), [source?.library]);
  const assets = source?.assets;
  const assetUrl = useMemo(() => assetUrlOf(assets ?? NO_ASSETS), [assets]);
  if (design === null || files === undefined) return null;
  const screen =
    props.files.find((file) => designFileKind(file) === "screen" && files.has(file)) ??
    design.screens[0];
  const text = screen === undefined ? undefined : files.get(screen)?.text;
  if (text === undefined) return null;
  return (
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
  /** Still being read: the design as it is stands under the line meanwhile. */
  readonly reading: boolean;
  /** Why it could not be read. */
  readonly failure: string | null;
  /** Absent for a person who may only look. */
  readonly onBringBack?: (() => Promise<string | null>) | undefined;
  readonly onNow: () => void;
}) {
  const [going, setGoing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { onBringBack } = props;
  return (
    <div className="flex flex-col items-center gap-2">
      <Toolbar aria-label="The design as it was" size="stage">
        <span className="flex items-center gap-1.5 ps-2 pe-1 text-caption whitespace-nowrap text-foreground">
          {props.reading ? <Spinner aria-label="Reading it" size="xs" /> : null}
          {`As it was ${agoWords(props.at, props.now, { style: "sentence" })}`}
        </span>
        {onBringBack === undefined || props.reading || props.failure !== null ? null : (
          <Button
            aria-busy={going}
            disabled={going}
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
        <Button onClick={props.onNow} size="sm" variant="ghost-muted">
          Back to now
        </Button>
      </Toolbar>
      {(failure ?? props.failure) === null ? null : <Failure cause={(failure ?? props.failure)!} />}
    </div>
  );
}
