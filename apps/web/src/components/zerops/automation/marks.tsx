/**
 * What Automation is drawn with: each kind of source by its mark, and, while there is nothing yet,
 * the seats of what will stand there in dashes: where tasks come from, and the Mates that take them.
 */
import { MATE_FACE, MATE_SHAPES, mateFaceParts } from "@t3tools/shared/brand";
import {
  CalendarClockIcon,
  HashIcon,
  MessagesSquareIcon,
  SquareKanbanIcon,
  WebhookIcon,
} from "lucide-react";

import { cn } from "~/lib/utils";

import { GITHUB_MARK, GitHubIcon } from "../../Icons";
import type { SourceKind } from "./automationWords";

const SOURCE_ICONS = {
  board: SquareKanbanIcon,
  github: GitHubIcon,
  slack: HashIcon,
  discord: MessagesSquareIcon,
  webhook: WebhookIcon,
  schedule: CalendarClockIcon,
} as const;

/** A source's mark: the Board, GitHub's, a channel's, a webhook's, a schedule's. */
export function SourceMark({
  kind,
  className = "size-4 text-muted-foreground",
}: {
  readonly kind: SourceKind | "board";
  readonly className?: string | undefined;
}) {
  const Icon = SOURCE_ICONS[kind];
  return <Icon aria-hidden="true" className={className} />;
}

/** A face at rest: nobody works here yet. */
const RESTING_EYES = mateFaceParts("idle").eyes;

/** The seat of a Mate that is not there yet: a face's outline in dashes, its eyes at rest. */
export function EmptyFace({ className = "size-6.5" }: { readonly className?: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox={MATE_FACE.viewBox}>
      <path
        d={MATE_SHAPES.squircle.d}
        stroke="currentColor"
        strokeDasharray="8 7"
        strokeWidth="3.5"
      />
      <path
        d={RESTING_EYES.map(
          ({ x, width }) => `M${String(x)} ${String(MATE_FACE.eyeCentreY)}h${String(width)}`,
        ).join("")}
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="5"
      />
    </svg>
  );
}

/** The second seat's place beside the first, in a face's 100-unit box: 8 px at the size drawn. */
const SECOND_SEAT = 131;

/** The seats of two Mates that are not there yet, in one drawing. */
export function EmptyFaces() {
  const outline = {
    d: MATE_SHAPES.squircle.d,
    stroke: "currentColor",
    strokeDasharray: "8 7",
    strokeWidth: 3.5,
  } as const;
  return (
    <svg
      aria-hidden="true"
      className="h-6.5 w-15 flex-none text-muted-foreground/60"
      fill="none"
      viewBox={`0 0 ${String(SECOND_SEAT + 100)} 100`}
    >
      <path {...outline} />
      <path {...outline} transform={`translate(${String(SECOND_SEAT)} 0)`} />
      <path
        d={[0, SECOND_SEAT]
          .flatMap((seat) =>
            RESTING_EYES.map(
              ({ x, width }) =>
                `M${String(seat + x)} ${String(MATE_FACE.eyeCentreY)}h${String(width)}`,
            ),
          )
          .join("")}
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="5"
      />
    </svg>
  );
}

/**
 * Where tasks will come from, in dashes: GitHub, a channel, a schedule. One drawing, its units half
 * a pixel, so the page that shows it before anything is there draws little for it. `leads`: an
 * arrow after them, to the Mates that will take what comes.
 */
export function EmptySources({ leads = false }: { readonly leads?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={cn("h-5.5 flex-none text-muted-foreground/60", leads ? "w-26" : "w-20.5")}
      fill="none"
      viewBox={leads ? "0 0 208 44" : "0 0 164 44"}
    >
      <path
        className="text-border"
        d="M43 22a21 21 0 1 1-42 0 21 21 0 0 1 42 0ZM103 22a21 21 0 1 1-42 0 21 21 0 0 1 42 0ZM163 22a21 21 0 1 1-42 0 21 21 0 0 1 42 0Z"
        stroke="currentColor"
        strokeDasharray="5 4"
        strokeWidth="2"
      />
      <path
        d={`M74 19h16M74 25h16M80 13l-2 18M86 13l-2 18M151 17.5V16a2 2 0 0 0-2-2h-14a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5M146 12v4M138 12v4M133 20h5M147.5 27.5 146 26.3V24M152 26a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z${leads ? "M182 22h20M193 13l9 9-9 9" : ""}`}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
      <path d={GITHUB_MARK} fill="currentColor" transform="translate(10 10) scale(1.5)" />
    </svg>
  );
}
