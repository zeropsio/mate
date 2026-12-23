/**
 * A change's screens in its review: each screen of a design it changed drawn as it stood before the
 * change and as the change leaves it, side by side, from the change's own files at both commits;
 * its text diff is one press away under them. Read only while the review shows them.
 */
import { useMemo, type ComponentProps } from "react";

import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { useDesignAtRevision } from "~/zerops/designs/useDesignAtRevision";

import { ReviewFiles } from "../../review/ZeropsReviewSurface";
import { assetUrlOf, designScreens } from "../panel/designFiles";
import { ScreenPicture } from "../panel/ScreenPicture";
import { changedDesigns, type ChangedDesign } from "./changedScreens.logic";
import { screenNameIn } from "../screenName";

type FilesProps = ComponentProps<typeof ReviewFiles>;

/** A screen's picture in the review: as wide as half the room, a desktop's shape at any width. */
const PICTURE_SHAPE = { aspectRatio: "16 / 10" } as const;

export interface ReviewScreensProps {
  readonly appId: string;
  readonly repo: string;
  /** The change's merge base; null, there is nothing before it to draw. */
  readonly base: string | null;
  readonly head: string;
  readonly files: NonNullable<FilesProps["files"]>;
  readonly diffOf: FilesProps["diffOf"];
  readonly onOpen: FilesProps["onOpen"];
  readonly fileAt: FilesProps["fileAt"];
}

/** The section's body; nothing where the change touches no screen of a design. */
export function ReviewScreens(props: ReviewScreensProps) {
  const designs = useMemo(() => changedDesigns(props.files), [props.files]);
  if (designs.length === 0) return null;
  return (
    <div className="flex flex-col gap-6" data-review-screens="">
      {designs.map((design) => (
        <ReviewDesign design={design} key={design.folder} {...props} />
      ))}
    </div>
  );
}

/** Whether a change touches screens of a design: its review shows them. */
export const changesScreens = (files: ReviewScreensProps["files"]): boolean =>
  changedDesigns(files).length > 0;

function ReviewDesign(props: ReviewScreensProps & { readonly design: ChangedDesign }) {
  const { design } = props;
  // A screen the change adds has no before, one it deletes no after: neither side is asked for it.
  const { was, is } = useMemo(
    () => ({
      was: design.screens.filter((screen) => screen.status !== "added").map(({ file }) => file),
      is: design.screens.filter((screen) => screen.status !== "deleted").map(({ file }) => file),
    }),
    [design.screens],
  );
  const before = useDesignAtRevision(
    { appId: props.appId, repo: props.repo, sha: props.base, folder: design.folder, screens: was },
    true,
  );
  const after = useDesignAtRevision(
    { appId: props.appId, repo: props.repo, sha: props.head, folder: design.folder, screens: is },
    true,
  );
  return (
    <div className="flex flex-col gap-5">
      {design.screens.map((screen) => {
        const file = props.files.find((each) => each.path === screen.path);
        return (
          <div className="flex flex-col gap-2" key={screen.path}>
            <div className="grid grid-cols-2 gap-3">
              <ScreenSide label="Before" read={before} screen={screen.file} />
              <ScreenSide label="After" read={after} screen={screen.file} />
            </div>
            {file === undefined ? null : (
              <ReviewFiles
                diffOf={props.diffOf}
                fileAt={props.fileAt}
                files={[file]}
                onOpen={props.onOpen}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function ScreenSide(props: {
  readonly label: string;
  readonly read: ReturnType<typeof useDesignAtRevision>;
  readonly screen: string;
}) {
  const { files, assets } = props.read;
  const inputs = useMemo(() => designScreens(files), [files]);
  const assetUrl = useMemo(() => assetUrlOf(assets), [assets]);
  const text = files.get(props.screen)?.text;
  const title = screenNameIn(files, props.screen);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <PictureFrame
        size="control"
        style={PICTURE_SHAPE}
        waiting={props.read.reading && text === undefined}
      >
        {text === undefined ? (
          props.read.reading ? null : (
            <span className="flex size-full items-center justify-center">
              <Text variant="meta">{props.label === "Before" ? "New screen" : "Removed"}</Text>
            </span>
          )
        ) : (
          <ScreenPicture
            assetUrl={assetUrl}
            className="size-full"
            design={inputs.page}
            text={text}
            title={`${title}, ${props.label.toLowerCase()}`}
          />
        )}
      </PictureFrame>
      <Text className="min-w-0" truncate variant="meta">
        {`${props.label} · ${title}`}
      </Text>
    </div>
  );
}
