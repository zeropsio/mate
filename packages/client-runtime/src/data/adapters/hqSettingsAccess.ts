import type { HqApi } from "../../zerops/hq/client.ts";
import {
  accessOffersId,
  accessOffersLink,
  accessOffersScope,
  gitStageAccessId,
  gitStageAccessLink,
  gitStageAccessScope,
  type AccessOffersKey,
  type GitStageAccessKey,
} from "../families/hqSettingsAccess.ts";
import { sameValue } from "../projections/equal.ts";
import type { SettingsAccessKey } from "../projections/settingsAccess.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { makeSettingsReads, type SettingRead } from "./hqSettingsReads.ts";

export function makeSettingsAccess({
  store,
  api,
}: {
  readonly store: AccountStore;
  readonly api: Pick<HqApi, "accessOffers" | "gitStageAccess">;
}) {
  const reads = makeSettingsReads(store);
  const offers = (key: AccessOffersKey): SettingRead<"hqAccessOffers"> => ({
    family: "hqAccessOffers",
    id: accessOffersId(key),
    scope: accessOffersScope(key),
    link: accessOffersLink(key),
    read: async (signal) => {
      const { may, members } = await api.accessOffers(key.projectId, signal);
      return { may: { addMember: may.addMember }, members };
    },
  });
  const stage = (key: GitStageAccessKey): SettingRead<"hqGitStageAccess"> => ({
    family: "hqGitStageAccess",
    id: gitStageAccessId(key),
    scope: gitStageAccessScope(key),
    link: gitStageAccessLink(key),
    read: (signal) => api.gitStageAccess(key.appId, key.stageId, signal),
  });
  const held = new Set<() => void>();

  return {
    accessChanged: () => {
      reads.againEvery("hqAccessOffers", () => true);
      reads.againEvery("hqGitStageAccess", () => true);
    },
    demand: ({ orgId, appId, projectIds, stageIds }: SettingsAccessKey) => {
      const projects = projectIds.map((projectId) => ({
        projectId,
        spec: offers({ orgId, projectId }),
      }));
      const stages = stageIds.map((stageId) => stage({ orgId, appId, stageId }));
      const releases = [
        ...projects.map(({ spec }) => reads.demand(spec)),
        ...stages.map((spec) => reads.demand(spec)),
      ];

      // The target roster and grants can change independently of the viewer's own access.
      const subject = () => {
        const current = readsOfState(store.state());
        return {
          members: current.fact("organizationMembers", orgId),
          projects: projects.map(({ projectId }) => current.fact("project", projectId)),
        };
      };
      let prior = subject();
      const stop = store.subscribe(() => {
        const next = subject();
        const old = prior;
        prior = next;
        const membershipChanged =
          old.members.kind === "known" &&
          (next.members.kind !== "known" || !sameValue(old.members.value, next.members.value));
        for (const [at, { spec }] of projects.entries()) {
          const previous = old.projects[at];
          const current = next.projects[at];
          const grantsChanged =
            previous?.kind === "known" &&
            (current?.kind !== "known" ||
              !sameValue(previous.value.userRoles, current.value.userRoles));
          if (membershipChanged || grantsChanged) reads.again(spec);
        }
      });
      const release = () => {
        if (!held.delete(release)) return;
        stop();
        for (const one of releases) one();
      };
      held.add(release);
      return release;
    },
    close: () => {
      for (const release of held) release();
      reads.close();
    },
  };
}
