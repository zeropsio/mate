import { cn } from "~/lib/utils";

import { useMarkPicture } from "./primitives/useMarkPicture";

/** An organization's letters: the first of its first two words, else its name's first two. */
function organizationLetters(name: string): string {
  const words = name
    .trim()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);
  const [first = "", second] = words;
  return (second === undefined ? first.slice(0, 2) : `${first.charAt(0)}${second.charAt(0)}`)
    .toLocaleUpperCase()
    .trim();
}

const SIZES = {
  /** On a person's photo, at its corner. */
  badge: "size-4.5 text-[8px]",
  sm: "size-5 text-[9px]",
  md: "size-6 text-[10px]",
  /** Leads an `md` row. */
  lg: "size-8 text-caption",
} as const;

/**
 * An organization wherever it is named: its picture, or its letters on a disc. A hairline keeps a
 * pale picture off the ground.
 */
export function OrganizationMark({
  name,
  picture,
  size = "sm",
  className,
}: {
  readonly name: string;
  readonly picture: string | null | undefined;
  readonly size?: keyof typeof SIZES;
  readonly className?: string;
}) {
  const { shown, image } = useMarkPicture(picture);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative grid flex-none place-items-center overflow-hidden rounded-full bg-foreground leading-none font-bold tracking-tight text-background",
        SIZES[size],
        // Under a picture the letters' disc ends a pixel in, so its ink never edges the picture.
        shown && "bg-clip-content p-px ring-1 ring-foreground/8",
        className,
      )}
      data-zerops-surface="organization-mark"
    >
      {organizationLetters(name)}
      {image}
    </span>
  );
}
