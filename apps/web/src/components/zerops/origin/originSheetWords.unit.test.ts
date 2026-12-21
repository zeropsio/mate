import { expect, it } from "vite-plus/test";

import { readGithubReturn } from "../github/githubReturn";
import { originMountStep, originSheetReturn } from "./originAsk.logic";

const zeropsMate = {
  appId: 5,
  name: "Zerops Mate",
  slug: "zerops-mate",
  owner: "acme",
  ownerType: "Organization",
  botLogin: "zerops-mate[bot]",
  setUpBy: "u-dana",
  setUpAt: "2026-11-01T08:00:00.000Z",
  public: true,
  installUrl: "https://github.com/apps/zerops-mate/installations/new",
  appUrl: "https://github.com/apps/zerops-mate",
  installTrip: true,
  unanswered: 0,
} as const;

const installation = (account: string, standing = "accepted", fullName = `${account}/site`) => ({
  installationId: account.length,
  appId: 5,
  account,
  accountType: "Organization",
  standing,
  addedBy: "u-dana",
  manageUrl: `https://github.com/organizations/${account}/settings/installations/1`,
  createsRepositories: false,
  repositories: [{ id: 1, fullName, private: true, defaultBranch: "main", usedBy: null }],
});

const stepOf = (input: {
  readonly installTrip?: boolean;
  readonly on: ReadonlyArray<unknown>;
  readonly admin?: boolean;
  readonly unanswered?: number;
  readonly returned?: "connected" | "requested" | "waiting" | null;
  readonly mountable?: boolean | undefined;
  readonly apps?: null;
  readonly repos?: undefined;
  readonly unreadable?: string;
}) =>
  originMountStep({
    ask: { url: "https://github.com/krls2020/jouda", repo: "app" },
    apps:
      input.apps === null
        ? null
        : ({
            kind: "ready",
            apps: [
              {
                ...zeropsMate,
                installTrip: input.installTrip ?? true,
                unanswered: input.unanswered ?? 0,
              },
            ],
            installations: input.on,
          } as never),
    repos: "repos" in input ? undefined : ([{ name: "app" }] as never),
    unreadable: input.unreadable,
    returned: input.returned ?? null,
    mountable: "mountable" in input ? input.mountable : true,
    viewerId: "u-ada",
    admin: input.admin ?? true,
    organization: "Acme",
  });

const wordsOf = (step: ReturnType<typeof stepOf>, _admin = true) => step.words;

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |             ? `${trip.app.name}, ${org}'s GitHub app, isn't allowed to see ${repository} yet.` →             ? `${trip.app.name} doesn't reach ${repository} yet.`
it("OASK-SHEET-WORDS: An organization's app installed elsewhere but not on the repository's account says what is missing (the app isn't allowed to see the repository), its one press gives it access on GitHub, and the line under it says GitHub asks to install the app on that account with the repository picked and that Mate sees it once the person is back; breaks: Karel sees 'doesn't reach … Add it on GitHub' and can't tell what to do (12-21 16:28)", () => {
  const step = stepOf({ on: [installation("acme")] });
  expect(step).toMatchObject({ kind: "not-reached", account: "krls2020", installed: null });
  expect(wordsOf(step)).toEqual({
    cause: "Zerops Mate, Acme's GitHub app, isn't allowed to see krls2020/jouda yet.",
    press: "Give Zerops Mate access on GitHub",
    next: "GitHub opens here: install Zerops Mate on krls2020 with jouda picked. Mate sees it as soon as you're back here.",
  });
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |           return step.installed !== null →           return false
it("OASK-SHEET-INSTALLED: Where the app is installed on the repository's account already, its press opens that installation's Repository access on GitHub in a new tab and the line says to add the repository there, not to install the app again; breaks: the person is sent to install an app GitHub shows as installed, and GitHub's page lands them nowhere (audit 9)", () => {
  const step = stepOf({ on: [installation("KRLS2020")] });
  expect(step).toMatchObject({ kind: "not-reached", installed: { standing: "accepted" } });
  expect(step.press).toEqual({
    kind: "page",
    url: "https://github.com/organizations/KRLS2020/settings/installations/1",
  });
  expect(wordsOf(step)?.next).toBe(
    "GitHub opens in a new tab: add jouda under Repository access of Zerops Mate on krls2020, then save. Mate sees it as soon as you're back here.",
  );
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |                   : `${add} Then ${okBy} OKs ${trip.app.name} on ${step.account} in Settings › Automation, and Mate sees it.`, →                   : `${add} ${ORIGIN_BACK_WORDS}`,
it("OASK-SHEET-WAITING-THERE: Where the app's installation on the account waits for an Owner or Admin's OK, the line says the OK in Settings › Automation is still needed after the repository is added; breaks: the person adds it on GitHub and waits for Mate to see it, which it never does before the OK (audit 9)", () => {
  const step = stepOf({ on: [installation("krls2020", "waiting")] });
  expect(wordsOf(step)?.next).toBe(
    "GitHub opens in a new tab: add jouda under Repository access of Zerops Mate on krls2020, then save. Then an Owner or Admin of Acme OKs Zerops Mate on krls2020 in Settings › Automation, and Mate sees it.",
  );
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |     if (there?.standing === "suspended") →     if (false)
it("OASK-SHEET-SUSPENDED: Where GitHub suspended the app's installation on the account, the sheet says so and an admin's press resumes it in Settings, a member is told whom to ask; breaks: the person is sent to GitHub to add a repository to an app that sees nothing while suspended (audit 9)", () => {
  const step = stepOf({ on: [installation("krls2020", "suspended")] });
  expect(step).toMatchObject({ kind: "suspended", account: "krls2020", app: "Zerops Mate" });
  expect(step.press).toEqual({ kind: "automation" });
  expect(stepOf({ on: [installation("krls2020", "suspended")], admin: false }).words?.next).toBe(
    "Ask an Owner or Admin of Acme to resume it in Settings › Automation.",
  );
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |     return reach.repository.archived === true →     return false
it("OASK-SHEET-ARCHIVED: A repository the app sees but GitHub archived says it takes no pushes and offers no connect; breaks: the person connects it and every push fails (audit 9)", () => {
  const on = [{ ...installation("krls2020", "accepted", "krls2020/jouda") }];
  on[0]!.repositories = [{ ...on[0]!.repositories[0]!, archived: true } as never];
  const step = stepOf({ on });
  expect(step).toMatchObject({ kind: "archived", repository: "krls2020/jouda" });
  expect(step.press).toBeNull();
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |       : usedBy !== null →       : false
it("OASK-SHEET-USED: A repository another project keeps its code on says which, where the person may read it, and offers no connect; breaks: HQ refuses the connect only after the press (audit 9)", () => {
  const on = [{ ...installation("krls2020", "accepted", "krls2020/jouda") }];
  on[0]!.repositories = [
    { ...on[0]!.repositories[0]!, usedBy: { application: null, repo: null } } as never,
  ];
  const step = stepOf({ on });
  expect(step).toMatchObject({ kind: "used", application: null });
  expect(step.words?.cause).toBe(
    "krls2020/jouda already keeps the code of a project you can't open, and a GitHub repository keeps one repository's code.",
  );
  expect(step.press).toBeNull();
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |     if (input.returned === "requested" && there === undefined) →     if (false)
it("OASK-SHEET-REQUESTED: Back from GitHub, which asked an owner of the account to approve the app, the sheet says so instead of sending the person to install it again; breaks: a member installs, GitHub asks the owner, and the sheet says 'isn't allowed to see' as if nothing happened (audit 1)", () => {
  const step = stepOf({ on: [installation("acme")], returned: "requested" });
  expect(step).toMatchObject({ kind: "requested", account: "krls2020", app: "Zerops Mate" });
  expect(step.words?.cause).toBe("GitHub sent your request to an owner of krls2020.");
  expect(step.words?.next).toBe(
    "When they approve, an Owner or Admin of Acme accepts Zerops Mate on krls2020 in Settings › Automation; then one press here connects krls2020/jouda.",
  );
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |       if (step.unanswered > 0) return { kind: "again" }; →       if (false) return { kind: "again" };
it("OASK-SHEET-UNANSWERED: Where GitHub didn't answer for an app, the press asks again rather than sending the person to give access they may have; breaks: the person installs an app twice because a read timed out (audit 9)", () => {
  const step = stepOf({ on: [], unanswered: 1 });
  expect(step.press).toEqual({ kind: "again" });
  expect(step.words?.press).toBe("Try again");
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |   if (input.mountable === undefined) return { kind: "reading", of: "hq" }; →   if (input.mountable === undefined) return { kind: "refused" };
it("OASK-SHEET-HQ-FIRST: HQ's refusal is said before GitHub's read, an unknown verdict is a read and not a refusal, and HQ's failed project read says its words with Try again; breaks: a member waits out GitHub to learn they may not, a slow HQ reads as 'you may not', and a failed read spins for ever (audit 6)", () => {
  expect(stepOf({ on: [], apps: null, mountable: false }).kind).toBe("refused");
  expect(stepOf({ on: [], mountable: undefined })).toMatchObject({ kind: "reading", of: "hq" });
  expect(stepOf({ on: [], apps: null })).toMatchObject({ kind: "reading", of: "github" });
  const failed = stepOf({ on: [], repos: undefined, unreadable: "Mate is taking long to answer." });
  expect(failed).toMatchObject({ kind: "unreadable", press: { kind: "again" } });
  expect(failed.words?.cause).toBe(
    "The project's repositories can't be read now: Mate is taking long to answer.",
  );
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |                 next: `GitHub opens in a new tab: ${onGithub}. Then ${okBy} OKs it in Settings › Automation, and Mate sees it.`, →                 next: `GitHub opens here: ${onGithub}. ${ORIGIN_BACK_WORDS}`,
it("OASK-SHEET-MEMBER: Someone who isn't an Owner or Admin is told GitHub opens in a new tab and that what they add waits for an Owner or Admin's OK; breaks: a member expects Mate to see the repository at once and waits on a sheet that can't change", () => {
  const step = stepOf({ on: [installation("acme")], installTrip: false, admin: false });
  expect(wordsOf(step, false)?.next).toBe(
    "GitHub opens in a new tab: install Zerops Mate on krls2020 with jouda picked. Then an Owner or Admin of Acme OKs it in Settings › Automation, and Mate sees it.",
  );
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |       : { kind: "unknown", failure: apps.words }; →       : { kind: "unknown" };
it("OASK-SHEET-UNKNOWN: A read of the organization's apps that failed or ran past HQ's deadline says what failed, in the read's own words, with Try again as its press; breaks: the sheet says only that HQ didn't say, never why", () => {
  const step = originMountStep({
    ask: { url: "https://github.com/krls2020/jouda", repo: "app" },
    apps: { kind: "unknown", words: "Mate is taking long to answer." },
    repos: [{ name: "app" }] as never,
    mountable: true,
    viewerId: "u-ada",
    admin: true,
    organization: "Acme",
  });
  expect(wordsOf(step)).toEqual({
    cause:
      "Mate couldn't learn which repositories Acme's GitHub apps may see: Mate is taking long to answer.",
    press: "Try again",
  });
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |   back.searchParams.set(ORIGIN_PARAM, originSheetMark(url)); →   back.hash = `#keep-on-github=${originSheetMark(url)}`;
it("OASK-SHEET-RETURN: HQ's trip to GitHub comes back to the page it left, marked in its query with the asked repository, an old answer and fragment dropped, so the card opens its sheet again there; breaks: HQ drops a fragment, and back from GitHub the person lands on a closed card and never sees that Mate now reaches the repository", () => {
  const back = originSheetReturn(
    "https://mate.example/c/1?tab=a&github=waiting#old",
    "https://github.com/KRLS2020/jouda.git",
  );
  expect(back).toBe("https://mate.example/c/1?tab=a&keep-on-github=github.com%2Fkrls2020%2Fjouda");
});

// witness: apps/web/src/components/zerops/github/githubReturn.ts |   params.delete("github"); →   params.get("github");
it("OASK-SHEET-BACK: the address back from GitHub is read once for the asked repository and GitHub's answer, and cleaned of all three; breaks: a reload or a shared link reopens the sheet and says GitHub's old answer again", () => {
  expect(
    readGithubReturn(
      "https://mate.example/c/1?tab=a&keep-on-github=github.com%2Fkrls2020%2Fjouda&github=requested",
    ),
  ).toEqual({
    back: { seen: null, origin: "github.com/krls2020/jouda", github: "requested" },
    cleaned: "/c/1?tab=a",
  });
  // A page HQ's trip did not come back to keeps its own `github`.
  expect(readGithubReturn("https://mate.example/x?github=1").cleaned).toBeNull();
});
