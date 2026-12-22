import { cn } from "~/lib/utils";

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
  badge: "size-4.25 text-[8px]",
  sm: "size-5 text-[9px]",
  md: "size-6 text-[10px]",
} as const;

/** An organization wherever it is named: its letters on a square, as every Zerops app draws it. */
export function OrganizationMark({
  name,
  size = "sm",
  className,
}: {
  readonly name: string;
  readonly size?: keyof typeof SIZES;
  readonly className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid flex-none place-items-center rounded-mark bg-foreground leading-none font-bold tracking-tight text-background",
        SIZES[size],
        className,
      )}
      data-zerops-surface="organization-mark"
    >
      {organizationLetters(name)}
    </span>
  );
}
