import type { AppWorkRead } from "@t3tools/client-runtime/data";
import {
  OUTSIDE_MATE,
  WORK_PRESS_WORDS,
  gitCiLine,
  sameCommit,
  type GroupFlow,
} from "@t3tools/client-runtime/zerops";
import { workStepWords } from "@t3tools/client-runtime/zerops/phaseWords";

import type { ZeropsProjectFlow } from "~/zerops/projectFlows";
import { applicationStage, type applicationPlaceFacts } from "../system/applicationPlaces.logic";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";
import { workMoment } from "../work/workTime";

type Places = {
  readonly flow: ZeropsProjectFlow | undefined;
  readonly groupFlow: GroupFlow | undefined;
  readonly facts: ReturnType<typeof applicationPlaceFacts> | undefined;
};

/** Once HQ planned the rollout, its jobs and the final live step say how far it got. */
function rolloutStep(
  production: ZeropsProjectFlow["environmentInputs"][number] | undefined,
  tag: string,
) {
  const rollout = production?.release;
  if (production === undefined || rollout?.tag !== tag || !rollout.planned) return undefined;
  const following = new Set(rollout.leftOut.map(({ job }) => job));
  const deploys = production.services.flatMap(({ deploy }) => {
    const job = deploy?.latest;
    return job !== undefined &&
      ((job.cause === "release" && job.ref === tag) || following.has(job.id))
      ? [job]
      : [];
  });
  const creation = production.releaseCreations?.find((entry) => entry.tag === tag);
  const steps = [
    ...(creation === undefined ? [] : [creation.state === "created"]),
    ...deploys.map(({ state }) => state === "live"),
    false,
  ];
  return workStepWords(steps.indexOf(false) + 1, steps.length);
}

export function boardProductionLine(
  { flow, groupFlow, facts }: Places,
  work: AppWorkRead["answer"] | undefined,
  release: ReleaseOffer,
  putLive: boolean,
  failedTag?: string,
) {
  const production = groupFlow?.production;
  const place = flow?.environments.find(({ tier }) => tier === "production")?.id;
  const shown = (text: string, press?: "release" | "progress" | "fix" | "put-live") => ({
    place,
    text,
    press,
  });
  if (production?.kind === "outside" || work?.release.reason === "outside-production")
    return shown(OUTSIDE_MATE);
  const chip = facts?.chip;
  if (chip?.state === "releasing" && chip.rollsBackTo !== undefined)
    return shown(`Rolling back to ${chip.rollsBackTo}`, "progress");
  if (release.releasing || production?.kind === "releasing") {
    const tag = release.inFlight ?? (production?.kind === "releasing" ? production.tag : undefined);
    if (tag === undefined) return shown("Releasing", "progress");
    const environment = flow?.environmentInputs.find(({ tier }) => tier === "production");
    const step = rolloutStep(environment, tag);
    return shown(`Releasing ${tag}${step === undefined ? "" : ` · ${step}`}`, "progress");
  }
  const failure = facts?.releases.kind === "answered" ? facts.releases.failure : undefined;
  const failed = failure?.tag ?? failedTag;
  if (failed !== undefined) {
    const reason = failure?.error?.trim();
    return shown(`${failed} didn't go live${reason ? ` · ${reason}` : ""}`, "fix");
  }
  const next = release.offered ? "release" : undefined;
  if (chip?.state === "down" && facts?.prodStop !== undefined) {
    const services = facts.down.get(facts.prodStop.id) ?? [];
    return shown(
      services.length === 0
        ? "Down"
        : services.length === 1
          ? `${services[0]} is down`
          : `${services.length} services are down`,
      next,
    );
  }
  if (chip?.state === "stopped") return shown("Stopped", next);
  const live = work?.live;
  const tag = live?.tag ?? flow?.releases.find((entry) => entry.standing === "live")?.tag;
  if (tag != null) {
    const since = workMoment(live?.at ?? facts?.productionSince, "since ");
    return shown(`runs ${tag}${since === undefined ? "" : ` · ${since}`}`, next);
  }
  if (production?.kind === "deploy-failed") return shown("Deploy failed", next);
  if (
    production !== undefined &&
    "line" in production &&
    (!("stop" in production) ||
      production.stop.state !== "empty" ||
      production.stop.git !== undefined)
  )
    return shown(production.line, next);
  if (production === undefined && work === undefined) return shown("Standing unavailable", next);
  return shown("Not live yet", next ?? (putLive ? "put-live" : undefined));
}

export function boardProductionPress(
  press: ReturnType<typeof boardProductionLine>["press"],
  tag: string | undefined,
  fix: string | undefined,
) {
  switch (press) {
    case "release":
      return tag === undefined ? WORK_PRESS_WORDS.review : WORK_PRESS_WORDS.release(tag);
    case "put-live":
      return WORK_PRESS_WORDS.first;
    case "progress":
      return "See progress";
    case "fix":
      return fix === undefined ? WORK_PRESS_WORDS.seeWhy : WORK_PRESS_WORDS.fix(fix);
    default:
      return undefined;
  }
}

/** Stage is the first place on the ladder that takes merges to main. */
export function boardStageLine({ flow, groupFlow }: Pick<Places, "flow" | "groupFlow">) {
  const environment = flow?.ladder.mainStages[0];
  const stop = groupFlow?.mainStages?.[0];
  const place = environment?.id ?? stop?.id;
  const read = applicationStage(flow);
  const stage = read?.stage;
  const shown = (text: string) => ({ place, text });
  const git = environment?.git ?? stop?.git;
  if (git !== undefined) {
    const checks = new Set(git.repositories.flatMap((repo) => gitCiLine(repo)?.words ?? []));
    return shown([git.line, ...checks].join(" · "));
  }
  if (stop?.state === "failed" || (stage?.failed?.length ?? 0) > 0)
    return shown("Stage build did not pass");
  const merging = flow?.merged.find(({ mergeCommitSha }) =>
    stage?.deploying.some((sha) => sameCommit(sha, mergeCommitSha)),
  );
  if (merging !== undefined) return shown(`takes the merge of #${merging.number}`);
  if ((stage?.deploying.length ?? 0) > 0 || stop?.state === "deploying")
    return shown("Building main");
  const tracked = environment?.services.filter(({ repository }) => repository !== undefined);
  const runsMain =
    tracked !== undefined &&
    tracked.length > 0 &&
    tracked.every(({ repository, deploy }) =>
      sameCommit(deploy?.live?.sha ?? undefined, stage?.mainHeads.get(repository ?? "")),
    );
  if (runsMain) {
    const main = groupFlow?.main;
    const ahead = main?.changeCount ?? main?.notLive;
    return shown(
      ahead === undefined || groupFlow?.production.kind === "outside"
        ? "runs main"
        : `runs main, ${ahead}${main?.changeCount === undefined && main?.notLiveAtLeast ? "+" : ""} ahead of production`,
    );
  }
  if ((stage?.runs.length ?? 0) > 0 || stop?.state === "deployed") return shown("Running");
  if (stop?.state === "empty") return shown("Waiting for main");
  if (groupFlow?.creatingStages.length) return shown("Coming up");
  if (flow?.declarationsRead && place === undefined && groupFlow?.unreadStages.length === 0)
    return shown("Not added");
  return shown("Standing unavailable");
}
