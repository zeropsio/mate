/**
 * A person at a seat, as every surface of the design shows them: their one face (their own colour
 * and picture, whichever Mate they sit at), and, where the same person sits at two Mates of the
 * design, that Mate's small face at its corner, so the two never look the same.
 */
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { PersonAvatar } from "~/components/zerops/primitives/PersonAvatar";

import type { RoomPerson } from "~/zerops/designs/designRoom";

export function SeatFace({
  person,
  size,
}: {
  readonly person: RoomPerson;
  readonly size: 16 | 20;
}) {
  if (person.mate === null) {
    return <PersonAvatar name={person.called} picture={person.picture} size={size} />;
  }
  return (
    <span className="relative inline-flex flex-none">
      <PersonAvatar name={person.called} picture={person.picture} size={size} />
      <span className="absolute -right-1 -bottom-1 size-2.5 overflow-visible">
        <span className="block origin-top-left scale-[0.625]">
          <MateFace shape={person.mate.shape} size={16} state="idle" tint={person.mate.tint} />
        </span>
      </span>
    </span>
  );
}
