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

import { GitHubIcon } from "../../Icons";
import type { SourceKind } from "./sourceKinds";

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

/** The seats of two Mates that are not there yet: a face's outline in dashes, its eyes at rest. */
export function EmptyFaces() {
  return (
    <span aria-hidden="true" className="flex flex-none items-center gap-2 text-muted-foreground/60">
      {["first", "second"].map((seat) => (
        <svg className="size-6.5" fill="none" key={seat} viewBox={MATE_FACE.viewBox}>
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
      ))}
    </span>
  );
}

/** Where tasks will come from, in dashes: GitHub, a channel, a schedule. */
const SEATS = ["github", "slack", "schedule"] as const;

/** Tasks come in and Mates take them, before any of it is there. */
export function EmptySources() {
  return (
    <span aria-hidden="true" className="flex flex-none items-center gap-2">
      {SEATS.map((kind) => (
        <span
          className="grid size-5.5 place-items-center rounded-full border border-dashed border-border"
          key={kind}
        >
          <SourceMark className="size-3 text-muted-foreground/60" kind={kind} />
        </span>
      ))}
    </span>
  );
}
