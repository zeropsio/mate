import { ArrowUpRightIcon } from "lucide-react";
import { deriveEnvironmentName } from "@t3tools/shared/hqEnvironment";
import {
  tokenExpiryLabel,
  type HqGitAdoption,
  type RepoListEntry,
} from "@t3tools/shared/hqChanges";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import type { GitEnvironmentSetup } from "~/zerops/setUpEnvironment";
import { Button } from "../ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
  gitAdoptionSentence,
  gitCiAccessRows,
  gitSetupBranchValid,
  gitSetupProposedBranch,
  gitSetupRepository,
  gitSetupRepositoryHint,
  gitSetupRepositories,
  gitSetupReview,
} from "./GitEnvironmentForm.logic";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { failureWords } from "@t3tools/shared/failureWords";

export interface GitEnvironmentFormProps {
  readonly groupName: string;
  readonly tier: "stage" | "production";
  readonly defaultName: string;
  readonly takenNames: ReadonlyArray<string> | undefined;
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
  readonly setup: GitEnvironmentSetup;
  readonly offered: { readonly add: boolean; readonly connect: boolean; readonly replace: boolean };
  /** HQ’s own reason this person cannot add a Git environment. */
  readonly unavailableReason?: string | undefined;
  /**
   * The repository, where it was chosen before the form (Put live's *Already live
   * elsewhere…*): the form starts at its token, or at the branch where it is connected already,
   * and its Back leaves the form (`onBack`).
   */
  readonly address?: string | undefined;
  readonly onBack?: () => void;
  readonly onCancel: () => void;
  readonly onAdded: (name: string) => void;
}

export function GitEnvironmentForm({
  groupName,
  tier,
  defaultName,
  takenNames,
  repos,
  setup,
  offered,
  unavailableReason,
  address: chosen,
  onBack,
  onCancel,
  onAdded,
}: GitEnvironmentFormProps) {
  const name =
    takenNames === undefined ? undefined : deriveEnvironmentName(defaultName, tier, takenNames);
  const id = useId();
  const [step, setStep] = useState<"repository" | "token" | "branch">(
    chosen === undefined ? "repository" : "token",
  );
  // A repository chosen before the form, until its connection is read.
  const [unread, setUnread] = useState(chosen !== undefined);
  const [address, setAddress] = useState(chosen ?? "");
  // What the person typed, and the one of them the remote is read for; the proposal until then.
  const [typed, setBranch] = useState<string>();
  const [asked, setReadBranch] = useState<string>();
  const [preview, setPreview] = useState<{
    key: string;
    adoption?: ReadonlyArray<HqGitAdoption>;
    error?: string;
  }>();
  const [pending, setPending] = useState<"connect" | "add">();
  const [notice, setNotice] = useState<string>();
  const [uncertain, setUncertain] = useState(false);
  const [token, setToken] = useState("");
  const [tested, setTested] = useState(false);
  // The repository as the token step showed it: a token is sent over that connection, never over
  // one another person made since. A test that ended shows it anew.
  const [opened, setOpened] = useState<ReturnType<typeof gitSetupRepository>>();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const repository = gitSetupRepository(repos, address, groupName);
  const remote = repository?.existing?.remote;
  const connected = repository?.connected === true;
  const proposed = gitSetupProposedBranch(tier, remote?.via);
  const branch = typed ?? proposed;
  const readBranch = asked ?? proposed;
  const stopped = repository?.stopped;
  if (unread && repository !== undefined) {
    setUnread(false);
    if (connected) setStep("branch");
  }
  const asksToken = step === "token" && stopped === undefined;
  if (asksToken && opened === undefined && repository !== undefined) setOpened(repository);
  const previewKey =
    step === "branch" && connected && offered.add && gitSetupBranchValid(readBranch) && !uncertain
      ? JSON.stringify([
          readBranch,
          gitSetupRepositories(repos)?.map(({ repo, leftOut }) => [
            repo.name,
            repo.mainHead,
            repo.remote?.url,
            repo.remote?.repositoryId,
            leftOut,
          ]),
        ])
      : undefined;
  const adoption =
    branch === readBranch && preview?.key === previewKey ? preview?.adoption : undefined;
  const reading = previewKey !== undefined && preview?.key !== previewKey;
  const review = gitSetupReview(repos, readBranch, adoption);
  const busy = pending !== undefined || reading;
  const canAdd =
    step === "branch" &&
    name !== undefined &&
    connected &&
    offered.add &&
    gitSetupBranchValid(branch) &&
    readBranch === branch &&
    review === "ready" &&
    !busy &&
    !uncertain;
  const readPreview = useEffectEvent((value: string) => setup.preview(value));
  // Read once for the chosen branch and exact repository evidence, never on a timer.
  useEffect(() => {
    if (previewKey === undefined) return;
    let current = true;
    void readPreview(readBranch).then(
      (result) => {
        if (current) setPreview({ key: previewKey, adoption: result });
      },
      (cause: unknown) => {
        if (current)
          setPreview({
            key: previewKey,
            error: failureWords(cause, "The branch couldn't be read."),
          });
      },
    );
    return () => {
      current = false;
    };
  }, [previewKey, readBranch]);

  async function act(action: "connect" | "add", run: () => Promise<void>) {
    if (busy || uncertain) return;
    setPending(action);
    setNotice(undefined);
    try {
      await run();
    } catch (cause) {
      if (!mounted.current) return;
      setNotice(failureWords(cause, "The setup couldn't be completed."));
      if (
        cause !== null &&
        typeof cause === "object" &&
        "kind" in cause &&
        cause.kind === "uncertain"
      )
        setUncertain(true);
      if (action === "add" && previewKey !== undefined) setPreview({ key: previewKey });
    } finally {
      if (mounted.current) setPending(undefined);
    }
  }

  return (
    <form
      className="flex min-h-0 flex-col"
      data-zerops-surface="git-environment-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (step === "repository") {
          if (repository && stopped === undefined && !busy && !uncertain)
            setStep(connected ? "branch" : "token");
        } else if (step === "token") {
          if (connected && !busy && !uncertain) setStep("branch");
        } else {
          setReadBranch(branch);
          if (!canAdd || adoption === undefined || name === undefined) return;
          void act("add", async () => {
            await setup.add({
              tier,
              name,
              target: { kind: "git", branch, delivery: "direct" },
              adoption,
            });
            if (mounted.current) onAdded(name);
          });
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {asksToken ? "A token that may write to it" : "A branch in your Git repository"}
        </DialogTitle>
        <DialogDescription>
          {asksToken
            ? `Give Mate access to ${repository?.guide.repository ?? "your repository"}.`
            : "Mate pushes there. What that repository does with a push is up to how it is set up."}
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        {step === "repository" ? (
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-repository`}>Repository</Label>
            <Input
              id={`${id}-repository`}
              value={address}
              placeholder="github.com/acme/app"
              autoComplete="off"
              spellCheck={false}
              disabled={busy || uncertain}
              onChange={(event) => {
                setAddress(event.target.value);
                setTested(false);
                setPreview(undefined);
                setNotice(undefined);
              }}
            />
            {connected || stopped !== undefined ? null : (
              <Text render={<p />} variant="note">
                {repository
                  ? `${repository.guide.hostLabel} · a token comes next`
                  : "A token comes next"}
              </Text>
            )}
            {address.trim() !== "" && repos !== undefined && repository === undefined ? (
              <Text render={<p />} role="alert" variant="error">
                {gitSetupRepositoryHint(address)}
              </Text>
            ) : null}
            {repos === undefined ? (
              <Text render={<p />} variant="note">
                Reading the application’s repositories…
              </Text>
            ) : null}
            {connected ? (
              <p className="text-body">
                {address} is already connected to {groupName}.
              </p>
            ) : null}
          </div>
        ) : null}
        {stopped !== undefined ? (
          <Text render={<p />} role="alert" variant="error">
            {stopped}
          </Text>
        ) : null}
        {asksToken && repository ? (
          <div className="space-y-3">
            {repository.guide.host === "github" ? (
              <>
                <p className="text-body">
                  Create a fine-grained token on GitHub for {repository.guide.repository} only. The
                  link fills in the name, owner, expiry and permissions.
                </p>
                <Button
                  className="-ms-2.5"
                  render={
                    <a href={repository.guide.tokenUrl} rel="noopener noreferrer" target="_blank" />
                  }
                  size="sm"
                  variant="link"
                >
                  Create the token on GitHub
                  <ArrowUpRightIcon aria-hidden="true" />
                </Button>
                <p className="text-body">
                  On GitHub, under Repository access choose Only select repositories and pick{" "}
                  {repository.guide.repository} — the link cannot do it for you.
                </p>
                <p className="text-body font-medium">On GitHub, check that it says</p>
                <ul className="space-y-1 text-body">
                  <li>Resource owner: {repository.guide.owner}</li>
                  <li>
                    Repository access: Only select repositories → {repository.guide.repository}
                  </li>
                  <li>{repository.guide.permission}</li>
                  <li>Workflows: Read and write (optional)</li>
                  <li>Expiration: 366 days</li>
                </ul>
                <Text render={<p />} variant="note">
                  Your organization may require approval or limit the token’s lifetime.
                </Text>
              </>
            ) : (
              <>
                <p className="text-body">
                  Create a personal access token with {repository.guide.permission}. Check{" "}
                  {repository.guide.hostLabel}’s settings; other hosts may use different permission
                  names.
                </p>
                <Button
                  className="-ms-2.5"
                  render={
                    <a href={repository.guide.tokenUrl} rel="noopener noreferrer" target="_blank" />
                  }
                  size="sm"
                  variant="link"
                >
                  {repository.guide.host === "unknown"
                    ? "Open likely token settings"
                    : `Create ${repository.guide.hostLabel} token`}
                  <ArrowUpRightIcon aria-hidden="true" />
                </Button>
              </>
            )}
            <Label htmlFor={`${id}-token`}>Token</Label>
            <Input
              id={`${id}-token`}
              type="password"
              value={token}
              autoComplete="off"
              disabled={busy || uncertain}
              onChange={(event) => setToken(event.target.value)}
            />
            <Button
              type="button"
              variant="secondary"
              disabled={
                busy ||
                uncertain ||
                token.trim() === "" ||
                opened === undefined ||
                !(opened.sameRemote ? offered.replace : offered.connect)
              }
              onClick={() => {
                const candidate = token.trim();
                if (candidate === "" || opened === undefined) return;
                void act("connect", async () => {
                  const result = await setup
                    .connect(
                      opened.name,
                      opened.url,
                      candidate,
                      opened.sameRemote,
                      opened.existing?.remote ?? null,
                    )
                    .finally(() => mounted.current && setOpened(undefined));
                  if (!mounted.current) return;
                  if (result.ok) setToken("");
                  setTested(result.ok);
                  setNotice(result.ok ? undefined : result.reason);
                });
              }}
            >
              Test
            </Button>
            <Text render={<p />} variant="note">
              Mate keeps it sealed. Agents and containers never see it.
            </Text>
            {pending === "connect" ? (
              <p role="status" className="text-body">
                Testing the token against {repository.guide.repository}…
              </p>
            ) : null}
            {tested && !connected ? (
              <p role="status" className="text-body">
                Token verified. Connecting the repository…
              </p>
            ) : null}
            {connected ? (
              <ul aria-label="Token test results" className="space-y-1 text-body">
                <li>Sees {repository.guide.repository}</li>
                <li>Can push to {repository.guide.repository}</li>
                {repository.guide.host === "github" ? (
                  <li className="text-muted-foreground">
                    A release that changes .github/workflows needs Workflows: Read and write, which
                    Mate can’t test.
                  </li>
                ) : null}
                <li>{tokenExpiryLabel(remote?.expiresAt ?? null)}</li>
              </ul>
            ) : null}
          </div>
        ) : null}
        {step === "branch" ? (
          <div className="space-y-3">
            <p className="break-all text-body">{repository?.url}</p>
            <Label htmlFor={`${id}-branch`}>Branch</Label>
            <Input
              id={`${id}-branch`}
              value={branch}
              disabled={pending !== undefined || uncertain}
              aria-invalid={!gitSetupBranchValid(branch)}
              onChange={(event) => {
                setBranch(event.target.value);
              }}
              onBlur={() => setReadBranch(branch)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  setReadBranch(branch);
                }
              }}
            />
            {!gitSetupBranchValid(branch) ? (
              <Text render={<p />} role="alert" variant="error">
                Enter an unreserved Git branch name. The mate/ prefix is reserved.
              </Text>
            ) : null}
            <p className="text-body font-medium">How Mate hands over</p>
            <p className="text-body">
              Push directly to {branch || "the branch"} — Mate must be the only one that writes to
              it.
            </p>
            <Text render={<p />} variant="note">
              A commit made on {branch || "the branch"} any other way stops Mate’s pushes until you
              settle it.
            </Text>
            {reading ? (
              <p role="status" className="text-body">
                Reading the remote branch and main…
              </p>
            ) : null}
            {review === "ready"
              ? adoption?.map((entry) => (
                  <div key={entry.repo} className="space-y-1 text-body">
                    {entry.branchRules === "none_on_plan" ? (
                      <p>No branch rules on this plan</p>
                    ) : null}
                    {/* A connection through GitHub's app has no token to add a permission to. */}
                    {entry.ci &&
                    repos?.find(({ name }) => name === entry.repo)?.remote?.via !== "app" ? (
                      <Text render={<ul />} variant="note" aria-label="Reads to show CI">
                        <li>Optional, to show CI:</li>
                        {gitCiAccessRows(entry.ci).map((row) => (
                          <li key={row}>{row}</li>
                        ))}
                      </Text>
                    ) : null}
                    <p>
                      {gitAdoptionSentence(entry, adoption)}
                      {entry.seed ? " Mate starts from the files already there." : ""}
                    </p>
                  </div>
                ))
              : null}
            <Text render={<p />} variant="note">
              {tier === "production"
                ? "Nothing is pushed now. The first push follows your next release."
                : "Nothing is pushed now. The first push follows the next merge."}{" "}
              The repository stays connected if you cancel.
            </Text>
          </div>
        ) : null}
        {preview?.key === previewKey && preview?.error ? (
          <Text render={<p />} variant="description" role="status">
            {preview.error}
          </Text>
        ) : null}
        {step === "branch" && name === undefined ? (
          takenNames === undefined ? (
            <Loading label="This project's environment names" shape="line" />
          ) : (
            <Text render={<p />} variant="description" role="status">
              This project has used all generated names. Remove an unused environment before adding
              another.
            </Text>
          )
        ) : null}
        {notice ? (
          <Text render={<p />} variant="description" role="status">
            {notice}
          </Text>
        ) : null}
        {uncertain ? (
          <Text render={<p />} variant="description">
            The setup may have gone through. Close this form and check the environment and
            repository records before trying again.
          </Text>
        ) : null}
        {pending === "add" ? (
          <Text render={<p />} variant="description" role="status">
            Adding environment… It may be added even if you close this form.
          </Text>
        ) : null}
        {!offered.add ? (
          <Text render={<p />} variant="description">
            {unavailableReason ?? "There is no answer yet."}
          </Text>
        ) : null}
      </DialogPanel>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {pending === "add" ? "Close" : "Cancel"}
        </Button>
        {step !== "repository" || onBack ? (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setToken("");
              setOpened(undefined);
              // A repository chosen before the form is changed where it was chosen.
              if (step === "repository" || (chosen !== undefined && (step === "token" || !tested)))
                onBack?.();
              else setStep(chosen === undefined ? "repository" : "token");
            }}
          >
            Back
          </Button>
        ) : null}
        <Button
          type="submit"
          disabled={
            step === "repository"
              ? repository === undefined || stopped !== undefined || busy || uncertain
              : step === "token"
                ? !connected || busy || uncertain
                : !canAdd
          }
        >
          {step !== "branch"
            ? "Continue"
            : pending === "add"
              ? "Adding…"
              : `Add ${tier} to ${groupName}`}
        </Button>
      </DialogFooter>
    </form>
  );
}
