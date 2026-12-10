import { Dot } from "~/components/ui/dot";
import { RealName } from "~/components/ui/real-name";
import type { RepoState } from "@t3tools/client-runtime/zerops/repoState";
import { codeRepoLine } from "./code.logic";

export function CodeRepoStatus({ state }: { readonly state: RepoState }) {
  const { tone, destination, text } = codeRepoLine(state);
  return (
    <>
      <Dot className="me-1.5 align-middle" tone={tone} />
      {destination === undefined ? null : (
        <>
          <RealName className="wrap-anywhere">{destination}</RealName>
          {" · "}
        </>
      )}
      {text}
    </>
  );
}
