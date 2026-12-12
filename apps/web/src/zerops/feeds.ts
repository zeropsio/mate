/** The web and desktop read the account's retained feed projections. Mobile keeps its current path. */
import { mateFeedAtom } from "@t3tools/client-runtime/data";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
const lifecycle = Atom.family((key: string) => {
  const [environmentId, input] = JSON.parse(key) as [
    EnvironmentId,
    { readonly threadId: ThreadId },
  ];
  return mateFeedAtom({ family: "mateLifecycle", environmentId, input });
});
const agentAuth = Atom.family((environmentId: EnvironmentId) =>
  mateFeedAtom({ family: "mateAgentAuth", environmentId, input: {} }),
);
const copies = Atom.family((environmentId: EnvironmentId) =>
  mateFeedAtom({ family: "mateCopies", environmentId, input: {} }),
);
/** A crew's feed; `""` the Mate's crew at work, else its first that stands. */
const crew = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((crewId: string) =>
    mateFeedAtom({ family: "mateCrew", environmentId, input: crewId === "" ? {} : { crewId } }),
  ),
);
const standUpVerdict = Atom.family((environmentId: EnvironmentId) =>
  mateFeedAtom({ family: "mateStandUpVerdict", environmentId, input: {} }),
);
export const zeropsFeeds = {
  copies: (environmentId: EnvironmentId) => copies(environmentId),
  lifecycle: (target: {
    readonly environmentId: EnvironmentId;
    readonly input: { readonly threadId: ThreadId };
  }) => lifecycle(JSON.stringify([target.environmentId, target.input])),
  agentAuth: (target: {
    readonly environmentId: EnvironmentId;
    readonly input: Record<string, never>;
  }) => agentAuth(target.environmentId),
  crew: (target: {
    readonly environmentId: EnvironmentId;
    readonly input: { readonly crewId?: string };
  }) => crew(target.environmentId)(target.input.crewId ?? ""),
  /** zcp's stand-up verdict, from the Mate's signed-in socket. */
  standUpVerdict: (environmentId: EnvironmentId) => standUpVerdict(environmentId),
};
