/**
 * crewMateChange — what `crew_change` makes of the crew's definition: another check or job for one
 * crewmate, or one more crewmate like one it has. The Mate's own refusals say what it can do.
 *
 * @module crewMateChange
 */
import {
  mateCrewmates,
  type CrewDefinition,
  type CrewHomeFile,
  type CrewMemberSpec,
} from "@t3tools/shared/crewHome";
import { crewHandleFor } from "@t3tools/shared/crewTemplates";

import type { CrewMateVerb } from "./crewSeams.ts";

export type CrewMateChange = Extract<CrewMateVerb, { readonly verb: "change" }>;

type Changed =
  | { readonly kind: "refused"; readonly text: string }
  | { readonly kind: "remove"; readonly handle: string; readonly done: string }
  | { readonly kind: "definition"; readonly definition: CrewDefinition; readonly done: string };

const named = (definition: CrewDefinition, name: string): CrewMemberSpec | undefined => {
  const asked = name.replace(/^@/u, "").toLowerCase();
  return (
    definition.members.find((member) => member.handle === asked) ??
    definition.members.find((member) => member.displayName.toLowerCase() === asked)
  );
};

export const changedCrew = (
  definition: CrewDefinition,
  files: ReadonlyArray<CrewHomeFile>,
  change: CrewMateChange,
): Changed => {
  const refused = (text: string): Changed => ({ kind: "refused", text });
  const nobody = (name: string) =>
    refused(
      `The crew has no crewmate ${name}: it has ${definition.members.map((member) => member.displayName).join(", ")}.`,
    );
  const member = named(definition, change.crewmate);
  if (change.remove === true) {
    return member === undefined
      ? nobody(change.crewmate)
      : {
          kind: "remove",
          handle: member.handle,
          done: `${member.displayName} left the crew. Tell the lead, so it gives its pieces to somebody else.`,
        };
  }
  if (change.like !== undefined) {
    if (member !== undefined)
      return refused(
        `${member.displayName} is in the crew already; a new crewmate needs a new name.`,
      );
    const like = named(definition, change.like);
    if (like === undefined) return nobody(change.like);
    if (like.kind === "lead")
      return refused("A crew has one lead: name a builder or a reviewer in like.");
    if (change.job === undefined)
      return refused(`Say in job what ${change.crewmate} does in the crew.`);
    const taken = new Set([
      ...mateCrewmates(files).map((mate) => mate.handle),
      ...definition.members.map((each) => each.handle),
    ]);
    // The copy, the face and the character are the other's own.
    const { leaseId: _lease, tint: _tint, persona: _persona, pinned: _pinned, ...rest } = like;
    // A pool gives it a copy of its own as the crew applies.
    const { host: _host, ...pooled } = rest;
    const seat = like.pool === undefined ? rest : pooled;
    const added: CrewMemberSpec = {
      ...seat,
      handle: crewHandleFor(change.crewmate, taken),
      displayName: change.crewmate,
      migrations: [],
      job: change.job,
      ...(change.check === undefined ? {} : { check: change.check }),
    };
    if (change.check !== undefined && like.kind !== "writer") return refused(NO_CHECK(like));
    return {
      kind: "definition",
      definition: { ...definition, members: [...definition.members, added] },
      done: `${added.displayName} joined the crew, set up as ${like.displayName}. Tell the lead what it is there for, so it gives it pieces.`,
    };
  }
  if (member === undefined) return nobody(change.crewmate);
  if (change.check === undefined && change.job === undefined)
    return refused(`Say what changes for ${member.displayName}: its check or its job.`);
  if (change.check !== undefined && member.kind !== "writer") return refused(NO_CHECK(member));
  return {
    kind: "definition",
    definition: {
      ...definition,
      members: definition.members.map((each) =>
        each.handle !== member.handle
          ? each
          : {
              ...each,
              ...(change.check === undefined ? {} : { check: change.check }),
              ...(change.job === undefined ? {} : { job: change.job }),
            },
      ),
    },
    done: [
      ...(change.check === undefined
        ? []
        : [`${member.displayName}'s work is checked with the new command from its next check on.`]),
      ...(change.job === undefined
        ? []
        : [`${member.displayName} reads its new job as its next turn starts.`]),
    ].join(" "),
  };
};

const NO_CHECK = (member: CrewMemberSpec): string =>
  `${member.displayName} builds nothing, so it has no check: only a builder has one.`;
