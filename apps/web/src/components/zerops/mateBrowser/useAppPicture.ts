import { useChangeReviewRead } from "~/zerops/useChangeSheet";
import {
  descriptionPicture,
  useHqPictureSource,
  useProjectedHqPicture,
  type ChangePictureState,
} from "~/zerops/useProjectedHqPicture";

import { absoluteDescription, descriptionFirstPicture } from "../review/ZeropsReview.logic";

/**
 * The picture a change's Mate put in its description (`descriptionFirstPicture`), read as the
 * person from HQ, which keeps a picture only where a change's text names it: what a sleeping or
 * stopped app looks like while nothing of it can be shown live. None where its description names
 * none HQ keeps; the change's record is held while it is drawn.
 */
export function useAppPicture(change: {
  readonly appId: string;
  readonly number: number;
}): ChangePictureState | undefined {
  const source = useHqPictureSource();
  const { read } = useChangeReviewRead(change);
  const body = read.kind === "read" ? read.detail.change.body : undefined;
  const src = descriptionFirstPicture(
    body === undefined ? undefined : absoluteDescription(body, source?.address),
  );
  const picture = src === undefined ? undefined : descriptionPicture(src, source?.address);
  const url = picture?.kind === "hq" ? picture.url : "";
  const state = useProjectedHqPicture(source, url, url !== "");
  return url === "" ? undefined : state;
}
