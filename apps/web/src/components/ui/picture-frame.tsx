"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "~/lib/utils";

import { Skeleton } from "./skeleton";

/**
 * A picture or a page shown in a frame of its own: a screenshot, a picture someone sent, a
 * design, a page a Mate published. Its corners clip what it holds and its hairline is drawn over
 * it, so a white screenshot still meets the ground it stands on; a quiet ground fills it until its
 * picture is there. While its picture is still on its way (`waiting`, or an `AssetImage` inside
 * still read) it holds its room as a picture loading, the kit's skeleton filling it, which fades
 * as the picture fades in: nothing moves when the picture comes or never does. Under a press around
 * it (a `Button variant="bare"` that opens the viewer) its hairline firms on hover; nowhere else, so
 * a picture with no press (a version that is gone) never lights as if it had one.
 *
 * `cut`: what it holds is taller than it and fades out at its foot.
 * `edge="off-foot"`: it stands on its stage's foot and runs off it (a design's page in a reply), so
 * its foot has neither corners nor a line.
 * `size` is its corner: `card` for a picture standing in a conversation or a report, `control` for
 * a thumbnail in a strip or a row, `mark` for a thumbnail at a line's height beside its words. `tone` is its edge's ink: `attention` for a picture of a check
 * that was retried, `failed` for one that failed.
 */
const pictureFrameVariants = cva(
  "group/picture relative block overflow-hidden bg-foreground/5 after:pointer-events-none after:absolute after:inset-0 after:inset-ring after:transition-shadow after:duration-150 after:ease-out-strong motion-reduce:after:transition-none data-waiting:bg-transparent data-waiting:after:inset-ring-0 has-data-image-pending:bg-transparent has-data-image-pending:after:inset-ring-0 [&>[data-image-frame]]:block [&>[data-image-frame]]:size-full",
  {
    defaultVariants: { size: "card", tone: "default", cut: false, edge: "all" },
    variants: {
      size: {
        card: "rounded-card after:rounded-card",
        control: "rounded-control after:rounded-control",
        mark: "rounded-mark after:rounded-mark",
      },
      // A picture taller than its frame, cut at the frame's foot: it fades out there, never ends
      // on a hard line mid-drawing.
      cut: {
        true: "mask-b-from-80%",
        false: "",
      },
      edge: {
        all: "",
        "off-foot": "rounded-b-none after:-bottom-px after:rounded-b-none",
      },
      tone: {
        default:
          "after:inset-ring-foreground/10 [:is(a,button):hover>&]:after:inset-ring-foreground/20",
        attention: "after:inset-ring-status-attention",
        failed: "after:inset-ring-status-failed",
      },
    },
  },
);

type PictureFrameProps = useRender.ComponentProps<"span"> &
  VariantProps<typeof pictureFrameVariants> & {
    /** Its picture is still on its way: the frame holds its room and paints nothing. */
    readonly waiting?: boolean | undefined;
  };

function PictureFrame({
  className,
  render,
  size,
  tone,
  cut,
  edge,
  waiting,
  children,
  ...props
}: PictureFrameProps) {
  const defaultProps = {
    className: cn(pictureFrameVariants({ size, tone, cut, edge }), className),
    "data-slot": "picture-frame",
    "data-waiting": waiting ? "" : undefined,
    children: (
      <>
        {/* Under the picture, seen only while it is on its way. Once the picture is shown it is
            hidden, not only transparent: a page whose skeleton stays in its layout reads as still
            loading. Shown, it inherits its frame's visibility and never forces `visible`, and only
            its leaving eases: a list kept out of sight is `visibility: hidden` over the open one,
            and a stand-in forced visible, or easing out as that list hid, painted through it — a
            grey box over another conversation's turn. */}
        <span
          aria-hidden="true"
          className="pointer-events-none invisible absolute inset-0 opacity-0 transition-[opacity,visibility] duration-200 ease-out-strong group-data-waiting/picture:[visibility:inherit] group-data-waiting/picture:opacity-100 group-data-waiting/picture:transition-none group-has-data-image-pending/picture:[visibility:inherit] group-has-data-image-pending/picture:opacity-100 group-has-data-image-pending/picture:transition-none motion-reduce:transition-none"
        >
          <Skeleton className="size-full" shape="block" surface="card" />
        </span>
        {children}
      </>
    ),
  };
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(defaultProps, props),
    render,
  });
}

export { PictureFrame };
