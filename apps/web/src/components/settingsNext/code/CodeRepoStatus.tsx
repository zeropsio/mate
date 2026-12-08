import type { repositoryStorage } from "@t3tools/client-runtime/zerops/gitBrowse/home";
import { Dot } from "~/components/ui/dot";
import { RealName } from "~/components/ui/real-name";
import { STORAGE_TONE } from "~/components/zerops/gitBrowser/GitRepositoryStorage";
import type { RepoState } from "~/components/zerops/gitMirror.logic";
import { codeRepoLine } from "./code.logic";

export function CodeRepoStatus({
  state,
  changes,
  readersLine,
  storage,
}: {
  readonly state: RepoState;
  /** The Mates' changes open on it, as our Git words them. */
  readonly changes?: string | undefined;
  readonly readersLine?: string | undefined;
  /** Its storage verdict: near or at its limit, its words lead the line before a push fails. */
  readonly storage?: ReturnType<typeof repositoryStorage>;
}) {
  const line = codeRepoLine(state);
  const { destination, text } = line;
  const tone = line.tone ?? (storage?.fill == null ? undefined : STORAGE_TONE[storage.fill]);
  const outOfSync = line.tone !== undefined && destination !== undefined;
  const details = [storage?.attention ?? undefined, changes, text, readersLine]
    .filter((part) => part !== undefined)
    .join(" · ");
  return (
    <>
      {tone === undefined ? null : <Dot className="me-1.5 align-middle" tone={tone} />}
      {outOfSync ? "Out of sync with " : null}
      {destination === undefined ? null : (
        <RealName className="wrap-anywhere">{destination}</RealName>
      )}
      {destination !== undefined && details !== "" ? " · " : null}
      {details}
    </>
  );
}
