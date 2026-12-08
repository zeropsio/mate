import { Dot } from "~/components/ui/dot";
import { RealName } from "~/components/ui/real-name";
import type { RepoState } from "~/components/zerops/gitMirror.logic";
import { codeRepoLine } from "./code.logic";

export function CodeRepoStatus({
  state,
  changes,
  readersLine,
}: {
  readonly state: RepoState;
  /** The Mates' changes open on it, as our Git words them. */
  readonly changes?: string | undefined;
  readonly readersLine?: string | undefined;
}) {
  const { tone, destination, text } = codeRepoLine(state);
  const details = [changes, text, readersLine].filter((part) => part !== undefined).join(" · ");
  return (
    <>
      {tone === undefined ? null : <Dot className="me-1.5 align-middle" tone={tone} />}
      {tone !== undefined && destination !== undefined ? "Out of sync with " : null}
      {destination === undefined ? null : (
        <RealName className="wrap-anywhere">{destination}</RealName>
      )}
      {destination !== undefined && details !== "" ? " · " : null}
      {details}
    </>
  );
}
