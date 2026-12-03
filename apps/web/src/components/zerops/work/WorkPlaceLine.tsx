import { WORK_PLACE_WORDS, WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Text } from "~/components/ui/text";

import { PreviewAddressTools } from "../preview/PreviewFoot";
import type { PlaceLine } from "../projects/projectCard.logic";
import { placeLineView } from "../system/PlaceLine.logic";
import { ActivityLine, type WorkActivity } from "./ActivityLine";

export function WorkPlaceLine({
  place,
  title,
  picture,
  words,
  activity,
  addStage,
}: {
  readonly place: PlaceLine | undefined;
  readonly title: string;
  readonly picture?: boolean | undefined;
  /** Null omits the position text when the caller owns the wording. */
  readonly words?: string | null | undefined;
  readonly activity?: WorkActivity | undefined;
  readonly addStage?: (() => void) | undefined;
}) {
  const view = place === undefined ? undefined : placeLineView(place);
  const position =
    words === undefined
      ? (view?.pill?.word ??
        view?.addressLine[1] ??
        view?.facts[0] ??
        view?.state ??
        (place === undefined ? WORK_PLACE_WORDS.none : undefined))
      : words;
  const address = picture ? undefined : view?.address;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <Dot hollow={place === undefined} tone={view?.tone ?? "neutral"} />
      <Text variant="meta">{title}</Text>
      {activity === undefined ? (
        position == null ? null : (
          <Text variant="meta">· {position}</Text>
        )
      ) : (
        <>
          <Text variant="meta">·</Text>
          <ActivityLine activity={activity} />
        </>
      )}
      {address === undefined ? null : (
        <span className="inline-flex min-w-0 items-center gap-1">
          <Text title={address.host} truncate variant="meta">
            · {address.host}
          </Text>
          <PreviewAddressTools address={address} />
        </span>
      )}
      {addStage === undefined ? null : (
        <Button onClick={addStage} size="xs" variant="link">
          {WORK_PRESS_WORDS.stage}
        </Button>
      )}
    </div>
  );
}
