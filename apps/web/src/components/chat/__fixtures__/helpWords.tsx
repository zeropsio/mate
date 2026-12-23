/** What the conversation says of a picture, a terminal's lines and a change's link it cannot carry on. */
import { ThreadId } from "@t3tools/contracts";

import { ComposerPendingTerminalContextChip } from "../ComposerPendingTerminalContexts";
import {
  ComposerPicture,
  ComposerPicturesContext,
  PicturesNotKept,
  type ComposerPictureView,
} from "../ComposerPicture";
import { UnreadChangeLink } from "../../zerops/ZeropsChangeLinkChip";

const picture = (fields: Partial<ComposerPictureView>): ComposerPictureView => ({
  id: "picture-1",
  number: 1,
  name: "home-page.png",
  src: "/icon-512.png",
  width: 160,
  height: 80,
  keepOriginal: false,
  preparing: false,
  failure: null,
  ...fields,
});
const PICTURES = [
  picture({ unsaved: true }),
  picture({ id: "picture-2", number: 2, width: 52, unsaved: true, keepOriginal: true }),
  picture({ id: "picture-3", number: 3 }),
];
const ignore = () => {};

/** Pictures in the composer, the first two this browser could not keep for a reload. */
export function UnsavedPictures() {
  return (
    <ComposerPicturesContext
      value={{
        pictures: new Map(PICTURES.map((entry) => [entry.id, entry])),
        onOpenPicture: ignore,
        onRemovePicture: ignore,
        onRetryPicture: ignore,
      }}
    >
      <div className="flex flex-wrap gap-3">
        {PICTURES.map((entry) => (
          <ComposerPicture id={entry.id} key={entry.id} />
        ))}
      </div>
      <PicturesNotKept pictures={PICTURES} />
    </ComposerPicturesContext>
  );
}

/** Lines of a terminal in the composer: held, and gone since they were added. */
export function TerminalLines() {
  const lines = {
    id: "lines-1",
    threadId: ThreadId.make("thread-help-words"),
    createdAt: "2026-12-22T09:00:00.000Z",
    terminalId: "terminal-1",
    terminalLabel: "Terminal 1",
    lineStart: 12,
    lineEnd: 18,
    text: "pnpm build\nDone in 4.1s",
  };
  return (
    <p className="grid justify-items-start gap-3 text-typed">
      <span>
        Why does this fail <ComposerPendingTerminalContextChip context={lines} />
      </span>
      <span>
        And this one <ComposerPendingTerminalContextChip context={{ ...lines, text: "" }} />
      </span>
    </p>
  );
}

const LINK = (
  <a className="font-medium text-primary" href="https://hq.example.dev/changes/17">
    hq.example.dev/changes/17
  </a>
);

/** A Mate's sentence with a change HQ does not show this reader, and one HQ gave no answer for. */
export function UnreadChanges() {
  return (
    <div className="grid gap-6 text-typed">
      <p>
        The footer went in with{" "}
        <UnreadChangeLink
          number={17}
          read={{ kind: "refused", reason: "You cannot see this change." }}
        >
          {LINK}
        </UnreadChangeLink>{" "}
        and is merged since Tuesday.
      </p>
      <p>
        The header went in with{" "}
        <UnreadChangeLink
          number={17}
          read={{ kind: "unavailable", reason: "HQ did not answer.", readAgain: ignore }}
        >
          {LINK}
        </UnreadChangeLink>{" "}
        and is merged since Tuesday.
      </p>
    </div>
  );
}
