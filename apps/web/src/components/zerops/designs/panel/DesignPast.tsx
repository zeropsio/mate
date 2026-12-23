/**
 * A design's history: its sittings with a picture of what each left, under the sign in the canvas's
 * corner; and, while one is looked at, the line over the canvas that says so and brings it back.
 */
import { sittingWords } from "@t3tools/client-runtime/zerops/designSitting";
import { designFileKind } from "@t3tools/shared/design/format";
import { readScreen } from "@t3tools/shared/design/tree";
import { listWords } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";
import { useEffect, useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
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
        {history.sittings.map((sitting) => {
          const isNow = sitting.id === newest;
          const names = listWords(sitting.by.map(({ name }) => name));
          return (
            <Row
              key={sitting.id}
              lead={
                <PictureFrame className="h-8 w-13" size="control">
                  <SittingPicture
                    files={sitting.files}
                    id={sitting.id}
                    library={props.library}
                    readPast={props.readPast}
                  />
                </PictureFrame>
              }
              line={sitting.beside === true ? `${names} · set aside` : names}
              meta={isNow ? "Now" : agoWords(sitting.at, props.now, { style: "compact" })}
              onClick={() => props.onLook(isNow ? null : sitting)}
              picked={props.shown === null ? isNow : sitting.id === props.shown}
              pressable
              thumbnail
              render={<button type="button" />}
              title={sittingWords(sitting, props.now)}
            />
          );
        })}
      </div>
    </section>
  );
}

/**
 * What a sitting left, small: the first screen it touched, else the design's first. Read once its
 * row is near the view: a long history reads what is looked at.
 */
function SittingPicture(props: {
  readonly id: string;
  readonly files: ReadonlyArray<string>;
  readonly library: DesignSource["library"];
  readonly readPast: (id: string) => Promise<DesignSource>;
}) {
  const { id, readPast } = props;
  const { ref, near } = useNearViewport<HTMLSpanElement>();
  const [source, setSource] = useState<DesignSource | null>(null);
  useEffect(() => {
    if (!near) return;
    let current = true;
    readPast(id).then(
      (past) => {
        if (current) setSource(past);
      },
      // Its row stands without one: pressed, it is asked again and says why it could not.
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [id, near, readPast]);
  const files = source?.files;
  const design = useMemo(() => (files === undefined ? null : designScreens(files)), [files]);
  const library = useMemo(() => composeLibraryOf(props.library ?? undefined), [props.library]);
  const assets = source?.assets;
  const assetUrl = useMemo(() => assetUrlOf(assets ?? NO_ASSETS), [assets]);
  const screen =
    props.files.find((file) => designFileKind(file) === "screen" && files?.has(file) === true) ??
    design?.screens[0];
  const text = screen === undefined ? undefined : files?.get(screen)?.text;
  return (
    <span className="block size-full" ref={ref}>
      {design === null || text === undefined ? null : (
        <ScreenPicture
          assetUrl={assetUrl}
          className="size-full"
          design={design.page}
          library={library}
          text={text}
          title={readScreen(text).head.title}
        />
      )}
    </span>
  );
}

const NO_ASSETS: DesignSource["assets"] = new Map();

/** Over a canvas that shows the design as it was. */
export function PastLine(props: {
  readonly at: string;
  readonly now: number;
  /** Still being read or drawn: what stood before is under the line meanwhile. */
  readonly reading: boolean;
  /** Back to now was pressed: the design is about to stand in its place. */
  readonly leaving: boolean;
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
          {props.reading || props.leaving ? <Spinner size="xs" /> : null}
          {`${props.reading ? "Reading it as it was" : "As it was"} ${agoWords(props.at, props.now, { style: "sentence" })}`}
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
      {failure === null ? null : <Failure cause={failure} />}
    </div>
  );
}
