import { Button } from "~/components/ui/button";
import { ComposerFrame } from "~/components/ui/composer-frame";
import { Textarea } from "~/components/ui/textarea";
import { LadderFilmReplay } from "~/components/zerops/ladderFilm";
import { LadderFilmPanel } from "~/components/zerops/ladderFilm/LadderFilmPanel";
import { MateComingFrame, MateComingHeader } from "~/components/zerops/ZeropsMateComingPage";
import { MateEmptyStateView } from "~/components/zerops/ZeropsMateEmptyState";

import type states from "./ladder-film.states";

type State = (typeof states.states)[number]["id"];

const placeholder = "Describe what you want to build or change…";

const mate = {
  name: "Your Mate",
  tint: "slate",
  shape: "squircle",
  connected: false,
  project: undefined,
  projectUrl: undefined,
} as const;

export function LadderFilmFixture({ frame }: { readonly frame: State }) {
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
    <MateComingFrame
      composer={<LadderFilmPanel frame={frame} />}
      header={<MateComingHeader mate={mate} />}
    >
      <MateEmptyStateView
        coming={{ kind: "coming", below: null }}
        mate={mate}
        phase={null}
        signIn={null}
        signInStanding={null}
        unknown={null}
      />
    </MateComingFrame>
  );
}
