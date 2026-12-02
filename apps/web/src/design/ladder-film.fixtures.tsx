import type { MateComing } from "@t3tools/client-runtime/data";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { ComposerFrame } from "~/components/ui/composer-frame";
import { Textarea } from "~/components/ui/textarea";
import { LadderFilmReplay } from "~/components/zerops/ladderFilm";
import { LadderFilmPanel } from "~/components/zerops/ladderFilm/LadderFilmPanel";
import {
  ComingBelow,
  MateComingFrame,
  MateComingHeader,
  type ArrivalProgress,
} from "~/components/zerops/ZeropsMateComingPage";
import { MateEmptyStateView } from "~/components/zerops/ZeropsMateEmptyState";

import type states from "./ladder-film.states";

type State = (typeof states.states)[number]["id"];

const placeholder = "Describe what you want to build or change…";

const mate = {
  name: "Vera",
  tint: "slate",
  shape: "squircle",
  connected: false,
  project: "Acme CRM",
  projectUrl: undefined,
} as const;

const nowMs = Date.parse("2026-01-01T00:00:48Z");
const computer = { id: "container", label: "Container", state: "active" } as const;
const progress: ArrivalProgress = {
  steps: [
    { id: "registry", label: mate.project, state: "done" },
    { id: "project", label: "Project", state: "done" },
    computer,
    { id: "public-access", label: "Public access", state: "waiting" },
    { id: "mate", label: mate.name, state: "waiting" },
    { id: "connect", label: "Conversation", state: "waiting" },
  ],
  active: computer,
  failed: null,
  doneCount: 2,
  total: 6,
  complete: false,
  startedAt: "2026-01-01T00:00:00Z",
};
const coming = { kind: "coming", line: "Coming up. A few minutes." } satisfies MateComing;

export function LadderFilmFixture({ frame }: { readonly frame: State }) {
  if (frame === "play") {
    return (
      <div className="mx-auto my-auto w-full max-w-[55rem]">
        <Card className="overflow-hidden" variant="well">
          <LadderFilmPanel />
        </Card>
      </div>
    );
  }
  if (frame === "gave-way") {
    return (
      <div className="mx-auto mt-auto w-full max-w-3xl px-3 pb-5" data-ladder-film-gave-way="">
        <ComposerFrame className="w-full">
          <Textarea
            aria-label={placeholder}
            className="flex-1"
            placeholder={placeholder}
            rows={1}
            size="line"
          />
          <Button disabled shape="round" size="sm">
            Send
          </Button>
        </ComposerFrame>
        <LadderFilmReplay />
      </div>
    );
  }

  return (
    <MateComingFrame header={<MateComingHeader mate={mate} />}>
      <MateEmptyStateView
        coming={{
          kind: "coming",
          pressed: true,
          sentence: "Usually two to four minutes.",
          below: (
            <ComingBelow
              coming={coming}
              film={<LadderFilmPanel frame={frame} />}
              mate={mate}
              nowMs={nowMs}
              progress={progress}
            />
          ),
        }}
        mate={mate}
        phase={null}
        signIn={null}
        signInStanding={null}
        unknown={null}
      />
    </MateComingFrame>
  );
}
