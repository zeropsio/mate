/**
 * A remote's address and access token, with the guide that names the exact token for the host
 * typed: the picker's token tab (GitHub or GitLab) and the row's Replace token share it.
 */
import { gitTokenGuide } from "@t3tools/shared/gitTokenGuide";
import { useId } from "react";

import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { OutLink } from "../../settings/automationParts";
import { Text } from "~/components/ui/text";

/** GitHub's page for a new fine-grained token, before the address names its owner. */
const GITHUB_NEW_TOKEN = "https://github.com/settings/personal-access-tokens/new";

/** An address and the token typed beside it, which goes to no host but the one it was typed for. */
export interface TokenDraft {
  readonly url: string;
  readonly token: string;
  /** The token's host; `null` while there is no token, or no address yet to say. */
  readonly host: string | null;
}

export const NO_TOKEN_DRAFT: TokenDraft = { url: "", token: "", host: null };

/** The host typed, also before its `https://` and in git's own `git@host:path`. */
const hostOf = (url: string) => {
  const typed = url.trim().replace(/^[\w.-]+@([^:/\s]+):(?!\d+(?:\/|$))/u, "$1/");
  try {
    return new URL(typed.includes("://") ? typed : `https://${typed}`).host;
  } catch {
    return null;
  }
};

export const tokenTyped = (draft: TokenDraft, token: string): TokenDraft => ({
  ...draft,
  token,
  host: token === "" ? null : hostOf(draft.url),
});

/** A new address keeps the token on its own host only; one typed first takes the host named first. */
export function addressTyped(draft: TokenDraft, url: string): TokenDraft {
  const host = hostOf(url);
  if (draft.token !== "" && draft.host === null) {
    const ready = tokenAddressReady(url, "");
    return { ...draft, url, host: ready ? host : null };
  }
  return host === draft.host ? { ...draft, url } : { url, token: "", host: null };
}

export function GithubTokenFields({
  url,
  onUrl,
  token,
  onToken,
  projectName,
}: {
  readonly url: string;
  /** Absent: the address is the remote's own and only the token changes. */
  readonly onUrl?: (url: string) => void;
  readonly token: string;
  readonly onToken: (token: string) => void;
  readonly projectName: string;
}) {
  const urlId = useId();
  const tokenId = useId();
  const guide = gitTokenGuide(url, projectName);
  return (
    <div className="grid gap-3">
      {onUrl === undefined ? null : (
        <div className="grid gap-1.5">
          <Label htmlFor={urlId}>Repository address</Label>
          <Input
            autoComplete="off"
            autoFocus
            id={urlId}
            nativeInput
            onChange={(event) => onUrl(event.target.value)}
            placeholder="https://gitlab.com/owner/name"
            size="sm"
            spellCheck={false}
            value={url}
          />
        </div>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor={tokenId}>Access token</Label>
        <Input
          aria-describedby={`${tokenId}-guide`}
          autoComplete="off"
          id={tokenId}
          nativeInput
          onChange={(event) => onToken(event.target.value)}
          size="sm"
          type="password"
          value={token}
        />
        <Text render={<p />} variant="note" id={`${tokenId}-guide`}>
          {guide.kind === "guide" ? (
            <>
              <OutLink href={guide.tokenUrl}>Create a token on {guide.hostLabel}</OutLink> ·{" "}
              {guide.repository} · {guide.permission}.
              {guide.host === "github"
                ? " Workflows: Read and write only if a release changes .github/workflows."
                : null}
            </>
          ) : (
            <>
              <OutLink href={GITHUB_NEW_TOKEN}>Create a token on GitHub</OutLink> · Select the
              repository · Contents, Issues and Webhooks: Read and write.
            </>
          )}
        </Text>
      </div>
    </div>
  );
}

/** Whether the address names a repository a token can be guided for. */
export const tokenAddressReady = (url: string, projectName: string) =>
  gitTokenGuide(url, projectName).kind === "guide";
