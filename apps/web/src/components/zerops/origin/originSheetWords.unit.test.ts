import { expect, it } from "vite-plus/test";

import { originMountStep, originSheetHash, originSheetReturn } from "./originAsk.logic";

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
}) =>
  originMountStep({
    ask: { url: "https://github.com/krls2020/jouda", repo: "app" },
    apps: {
      kind: "ready",
      apps: [{ ...zeropsMate, installTrip: input.installTrip ?? true }],
      installations: input.on,
    } as never,
    repos: [{ name: "app" }] as never,
    mountable: true,
    viewerId: "u-ada",
    admin: input.admin ?? true,
    organization: "Acme",
  });

const wordsOf = (step: ReturnType<typeof stepOf>, _admin = true) => step.words;

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |             ? `${trip.app.name}, ${org}'s GitHub app, isn't allowed to see ${repository} yet.` →             ? `${trip.app.name} doesn't reach ${repository} yet.`
it("OASK-SHEET-WORDS: An organization's app installed elsewhere but not on the repository's account says what is missing (the app isn't allowed to see the repository), its one press gives it access on GitHub, and the line under it says GitHub asks to install the app on that account with the repository picked and that Mate sees it once the person is back; breaks: Karel sees 'doesn't reach … Add it on GitHub' and can't tell what to do (12-21 16:28)", () => {
  const step = stepOf({ on: [installation("acme")] });
  expect(step).toMatchObject({ kind: "not-reached", account: "krls2020", installed: false });
  expect(wordsOf(step)).toEqual({
    cause: "Zerops Mate, Acme's GitHub app, isn't allowed to see krls2020/jouda yet.",
    press: "Give Zerops Mate access on GitHub",
    next: "GitHub opens here: install Zerops Mate on krls2020 with jouda picked. Mate sees it as soon as you're back here.",
  });
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |         (each) => each.appId === trip.app.appId && each.account.toLowerCase() === account, →         (each) => false && each.appId === trip.app.appId,
it("OASK-SHEET-INSTALLED: Where the app is installed on the repository's account already, the line says to add the repository under the installation's Repository access, not to install the app again; breaks: the person is sent to install an app GitHub shows as installed", () => {
  const step = stepOf({ on: [installation("KRLS2020")] });
  expect(step).toMatchObject({ kind: "not-reached", installed: true });
  expect(wordsOf(step)?.next).toBe(
    "GitHub opens here: add jouda under Repository access of Zerops Mate on krls2020, then save. Mate sees it as soon as you're back here.",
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
    apps: { kind: "unknown", words: "HQ is taking long to answer." },
    repos: [{ name: "app" }] as never,
    mountable: true,
    viewerId: "u-ada",
    admin: true,
    organization: "Acme",
  });
  expect(wordsOf(step)).toEqual({
    cause:
      "Mate couldn't learn which repositories Acme's GitHub apps may see: HQ is taking long to answer.",
    press: "Try again",
  });
});

// witness: apps/web/src/components/zerops/origin/originAsk.logic.ts |   return `${href.split("#")[0] ?? href}${originSheetHash(url)}`; →   return href;
it("OASK-SHEET-RETURN: HQ's trip to GitHub comes back to the page it left, marked with the asked repository, so the card opens its sheet again there; breaks: back from GitHub the person lands on a closed card and never sees that Mate now reaches the repository", () => {
  const back = originSheetReturn(
    "https://mate.example/c/1#old",
    "https://github.com/KRLS2020/jouda.git",
  );
  expect(back).toBe(
    `https://mate.example/c/1${originSheetHash("https://github.com/krls2020/jouda")}`,
  );
});
