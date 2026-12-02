import { useState } from "react";

import { InlineButton } from "~/components/ui/button";
import {
  Dialog,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Text } from "~/components/ui/text";

import { LadderFilmPanel } from "./LadderFilmPanel";
import { ladderFilmElapsed } from "./visit";

export function LadderFilm() {
  const [elapsed] = useState(ladderFilmElapsed);
  return <LadderFilmPanel elapsed={elapsed} />;
}

export function LadderFilmReplay() {
  return (
    <Dialog>
      <Text className="mt-2 text-center" data-ladder-film-replay="" render={<p />} variant="note">
        How work flows in Mate · <DialogTrigger render={<InlineButton />}>Replay</DialogTrigger>
      </Text>
      <DialogPopup className="max-w-[calc(55rem+2px)] overflow-y-auto" placement="center">
        <DialogHeader>
          <DialogTitle>How work flows in Mate</DialogTitle>
        </DialogHeader>
        <LadderFilmPanel />
      </DialogPopup>
    </Dialog>
  );
}
