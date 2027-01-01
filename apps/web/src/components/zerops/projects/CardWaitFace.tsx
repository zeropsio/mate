import {
  CirclePauseIcon,
  GitMergeIcon,
  KeyRoundIcon,
  PackageIcon,
  SquareKanbanIcon,
  UserIcon,
} from "lucide-react";

import { GitHubIcon } from "~/components/Icons";
import { isMateWait, type NeedsYouEntry } from "~/zerops/waiting.logic";
import { waitAskers } from "~/zerops/waitingKinds";

import { MateFace, MateFaceAsMark, PersonAvatar } from "../primitives";

/**
 * Who wants it, leading a wait's row on a project's card: the person who asked, else the Mate or
 * the crewmate; where nobody is named, what it is about.
 */
export function CardWaitFace({ wait }: { readonly wait: NeedsYouEntry }) {
  if (wait.kind === "hold") return <GitHubIcon className="size-4" />;
  const { item } = wait;
  const [person] = waitAskers(item);
  if (person !== undefined)
    return <PersonAvatar name={person.called} picture={person.avatarUrl} size={24} />;
  if (isMateWait(item))
    return (
      <MateFaceAsMark.Provider value={item.mate.chief === true}>
        <MateFace shape={item.mate.shape} size={24} state={item.mate.face} tint={item.mate.tint} />
      </MateFaceAsMark.Provider>
    );
  switch (item.kind) {
    case "crew":
      return (
        <MateFace
          shape={item.crew.crewmate.shape}
          size={24}
          state="needs"
          tint={item.crew.crewmate.tint}
        />
      );
    case "task":
      return <MateFace shape={item.task.shape} size={24} state="needs" tint={item.task.tint} />;
    case "old-key":
      return (
        <MateFaceAsMark.Provider value={item.oldKey.chief === true}>
          <MateFace shape={item.oldKey.shape} size={24} state="idle" tint={item.oldKey.tint} />
        </MateFaceAsMark.Provider>
      );
    case "work":
      return <GitMergeIcon className="size-4" />;
    case "asked":
    case "held":
      return <SquareKanbanIcon className="size-4" />;
    case "connection":
    case "installation":
      return <GitHubIcon className="size-4" />;
    case "model-key":
    case "voice-key":
    case "pictures-key":
      return <KeyRoundIcon className="size-4" />;
    case "operation":
      return <CirclePauseIcon className="size-4" />;
    case "read-access":
    case "voice-ask":
    case "pictures-ask":
      return <UserIcon className="size-4" />;
    case "release":
    case "release-asked":
      return <PackageIcon className="size-4" />;
  }
}
