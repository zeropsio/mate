import { GitMergeIcon, PackageIcon, SquareKanbanIcon } from "lucide-react";

import { GitHubIcon } from "~/components/Icons";
import { waitAskers, type ProjectWait } from "~/zerops/projectWaits.logic";
import { isMateWait } from "~/zerops/waiting.logic";

import { MateFace, PersonAvatar } from "../primitives";

/**
 * Who wants it, leading a wait's row on a project's card: the person who asked, else the Mate or
 * the crewmate; where nobody is named, what it is about.
 */
export function CardWaitFace({ wait }: { readonly wait: ProjectWait }) {
  if (wait.kind === "hold") return <GitHubIcon className="size-4" />;
  const { item } = wait;
  const [person] = waitAskers(item);
  if (person !== undefined)
    return <PersonAvatar name={person.called} picture={person.avatarUrl} size={24} />;
  if (isMateWait(item))
    return (
      <MateFace shape={item.mate.shape} size={24} state={item.mate.face} tint={item.mate.tint} />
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
    case "work":
      return <GitMergeIcon className="size-4" />;
    case "asked":
    case "held":
      return <SquareKanbanIcon className="size-4" />;
    case "release":
    case "release-asked":
      return <PackageIcon className="size-4" />;
  }
}
