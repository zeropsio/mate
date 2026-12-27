/**
 * A change's screens in its review: each page of a design it touches as it stood before the change
 * and as the change leaves it (`ScreenChange`), from the change's own files at both commits; its
 * text diff is one press away under them. Read only while the review shows them. The page as the
 * change leaves it is a press: it opens the design at that screen, with the change's Mate
 * (`mateDesignPath`); a design whose place on a Mate the change does not say stays a picture.
 */
import { looseThingOf } from "@t3tools/shared/design/loose";
import { readScreen } from "@t3tools/shared/design/tree";
import { ArrowRightIcon } from "lucide-react";
import { use, useMemo, type ComponentProps } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import { useDesignAtRevision } from "~/zerops/designs/useDesignAtRevision";
import { useOpenMate } from "~/zerops/useOpenMate";

import { LeaveDialogContext } from "../../gitBrowser/GitBrowserLink";
import { ReviewFiles } from "../../review/ZeropsReviewSurface";
import { assetUrlOf, designScreens } from "../panel/designFiles";
import { useDesignReveal } from "../panel/designReveal";
import { ScreenPicture } from "../panel/ScreenPicture";
import { changedDesigns, mateDesignPath, type ChangedDesign } from "./changedScreens.logic";
import { sheetShapeOf } from "./turnDesigns.logic";
import { screenNameIn } from "../screenName";

type FilesProps = ComponentProps<typeof ReviewFiles>;

export interface ReviewScreensProps {
  readonly appId: string;
  readonly repo: string;
  /** The change's Mate: a screen's picture opens the design with it. */
  readonly mateProjectId: string | undefined;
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
  // A shape lying loose on the canvas is no page: its lines alone, no sheets.
  const loose = useMemo(
    () =>
      new Set(
        design.screens.flatMap(({ file }) => {
          const text = (after.files.get(file) ?? before.files.get(file))?.text;
          const theme =
            (after.files.get("theme.css") ?? before.files.get("theme.css"))?.text ?? null;
          return text !== undefined && looseThingOf(readScreen(text), theme) !== null ? [file] : [];
        }),
      ),
    [after.files, before.files, design.screens],
  );
  const openMate = useOpenMate();
  const leave = use(LeaveDialogContext);
  const path = mateDesignPath(props.repo, design.folder);
  const { mateProjectId } = props;
  // The design at that screen, in the conversation of the change's Mate; the review closes for it.
  const open =
    path === null || mateProjectId === undefined
      ? undefined
      : (screen: string) => {
          leave?.();
          openMate({ projectId: mateProjectId }, (conversation) =>
            useDesignReveal.getState().show(
              { design: path, file: screen, lines: null },
              {
                conversation,
                name: design.folder.slice(design.folder.lastIndexOf("/") + 1),
                from: null,
              },
            ),
          );
        };
  return (
    <div className="flex flex-col gap-6">
      {design.screens.map((screen) => {
        const file = props.files.find((each) => each.path === screen.path);
        return (
          <div className="flex flex-col gap-2.5" key={screen.path}>
            {loose.has(screen.file) ? null : (
              <ScreenChange
                after={screen.status === "deleted" ? null : after}
                before={screen.status === "added" ? null : before}
                onOpen={open === undefined ? undefined : () => open(screen.file)}
                screen={screen.file}
              />
            )}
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

/** A design's files at one side of a change, as `useDesignAtRevision` reads them. */
type SideRead = Pick<ReturnType<typeof useDesignAtRevision>, "files" | "assets" | "reading">;

/** A sheet in a review is at most this tall. */
const SHEET_MOST_HEIGHT = 260;
/** Until a side is read, a desktop page's shape holds its room. */
const UNREAD_SHAPE = { width: 1440, height: 900 } as const;

/**
 * One page a change touches: its name, then the page as it stood and as the change leaves it, each a
 * sheet in the page's own shape, at one scale. A page the change brings is its one sheet, marked
 * New; one it takes away, the sheet it was, its name struck. Nothing is drawn for the side that
 * does not exist.
 */
export function ScreenChange(props: {
  readonly screen: string;
  /** Null: the change brings the page. */
  readonly before: SideRead | null;
  /** Null: the change takes the page away. */
  readonly after: SideRead | null;
  /** Opens the design at this screen; none where the change does not say where it stands. */
  readonly onOpen?: (() => void) | undefined;
}) {
  const named = props.after ?? props.before;
  const title = named === null ? props.screen : screenNameIn(named.files, props.screen);
  return (
    <div className="flex min-w-0 flex-col gap-2" data-screen-change="">
      <div className="flex min-w-0 items-center gap-2">
        <Text className="min-w-0" truncate variant="heading">
          {props.after === null ? <s>{title}</s> : title}
        </Text>
        {props.before === null ? (
          <Badge tone="info">New</Badge>
        ) : props.after === null ? (
          <Text variant="meta">Removed</Text>
        ) : null}
      </div>
      <div className="flex min-w-0 items-center gap-3">
        {props.before === null ? null : (
          <ScreenSide
            quiet={props.after !== null}
            read={props.before}
            screen={props.screen}
            title={`${title}, before`}
          />
        )}
        {props.before === null || props.after === null ? null : (
          <ArrowRightIcon aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
        )}
        {props.after === null ? null : (
          <ScreenSide
            onOpen={props.onOpen}
            quiet={false}
            read={props.after}
            screen={props.screen}
            title={props.before === null ? title : `${title}, after`}
          />
        )}
      </div>
    </div>
  );
}

function ScreenSide(props: {
  readonly read: SideRead;
  readonly screen: string;
  readonly title: string;
  /** How it stood, beside how it is: it stands back. */
  readonly quiet: boolean;
  readonly onOpen?: (() => void) | undefined;
}) {
  const { files, assets } = props.read;
  const inputs = useMemo(() => designScreens(files), [files]);
  const assetUrl = useMemo(() => assetUrlOf(assets), [assets]);
  const text = files.get(props.screen)?.text;
  const shape = useMemo(() => {
    const { width, height } = text === undefined ? UNREAD_SHAPE : sheetShapeOf(text, props.screen);
    return {
      aspectRatio: `${String(width)} / ${String(height)}`,
      maxWidth: Math.round((SHEET_MOST_HEIGHT * width) / height),
      flexGrow: width,
    };
  }, [props.screen, text]);
  if (text === undefined && !props.read.reading) return null;
  const picture = (
    <PictureFrame className="size-full" size="control" waiting={text === undefined}>
      {text === undefined ? null : (
        <ScreenPicture
          assetUrl={assetUrl}
          className="size-full"
          design={inputs.page}
          fromTop
          text={text}
          title={props.title}
        />
      )}
    </PictureFrame>
  );
  return (
    <span className={cn("flex min-w-0 basis-0", props.quiet && "opacity-70")} style={shape}>
      {props.onOpen === undefined ? (
        picture
      ) : (
        <Button
          aria-label={`${props.title}: open it in the design`}
          className="size-full"
          onClick={props.onOpen}
          variant="bare"
        >
          {picture}
        </Button>
      )}
    </span>
  );
}
