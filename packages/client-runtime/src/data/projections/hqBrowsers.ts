import type { HqBrowsers } from "@t3tools/shared/hqBrowsers";
import {
  OTHER_WAITS_PROTOCOL,
  type HqNewBrowser,
  type HqOpenBrowser,
} from "@t3tools/shared/hqStream";
import type { BrowserStanding } from "../../zerops/hq/browserStanding.ts";
import { browsersScope } from "../families/hqBrowsers.ts";
import { hqNewBrowsersScope } from "../families/hqNewBrowsers.ts";
import { hqOpenBrowsersScope } from "../families/hqOpenBrowsers.ts";
import { otherWaitsDemand } from "../families/hqOtherWaits.ts";
import { hqProtocolOf } from "../families/hqProtocol.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

export const liveBrowsers: Projection<string, readonly HqNewBrowser[] | null> = {
  name: "liveBrowsers",
  keyOf: (id) => id,
  derive: (read, orgId) => {
    if (hqProtocolOf(read, orgId)?.otherWaits !== OTHER_WAITS_PROTOCOL) return null;
    return read.members(hqNewBrowsersScope(orgId)).ids.flatMap((id) => {
      const row = read.fact("hqNewBrowsers", id);
      return row.kind === "known" && row.value.id === id ? [row.value] : [];
    });
  },
  equals: sameValue,
};

/** The person's browsers with Mate open now, the longest open first. HQ counts none without a key. */
export const openBrowsers: Projection<string, readonly HqOpenBrowser[] | null> = {
  name: "openBrowsers",
  keyOf: (id) => id,
  demand: (_read, orgId) => [otherWaitsDemand(orgId)],
  derive: (read, orgId) => {
    if (liveBrowsers.derive(read, orgId) === null) return null;
    return read
      .members(hqOpenBrowsersScope(orgId))
      .ids.flatMap((id) => {
        const row = read.fact("hqOpenBrowsers", id);
        return row.kind !== "known" || row.value.id !== id ? [] : [row.value];
      })
      .sort((a, b) => Date.parse(a.openedAt) - Date.parse(b.openedAt));
  },
  equals: sameValue,
};

type Listed = HqBrowsers["browsers"][number];

/** When it was signed out, while it has not come back since. */
const signedOutSince = ({ signedOutAt, lastUsedAt }: Listed) =>
  signedOutAt && Date.parse(signedOutAt) >= Date.parse(lastUsedAt) ? signedOutAt : undefined;

export function browsersView(
  list: HqBrowsers | null,
  live: readonly HqNewBrowser[] | null,
  standing: Pick<BrowserStanding, "id" | "known"> | null,
) {
  const claims =
    !list || !live || !standing || list.this !== standing.id
      ? "unread"
      : list.known
        ? "known"
        : "new";
  const rows = (live && list ? list.browsers : []).map((row) => ({
    id: row.id,
    name: row.name,
    known: row.known,
    firstUsedAt: row.firstUsedAt,
    lastUsedAt: row.lastUsedAt,
    signedOutAt: signedOutSince(row),
    own: claims !== "unread" && row.id === list?.this,
  }));
  const here = list?.browsers.find((row) => row.id === list.this);
  const pending = new Map(live?.map((row) => [row.id, row.code]));
  const own =
    claims === "new" && here?.code && pending.get(here.id) === here.code
      ? { id: here.id, code: here.code }
      : null;
  const questions =
    claims !== "known" || !list
      ? []
      : list.browsers
          .flatMap((row) => {
            const { id, known, key, number, code, name, firstUsedAt } = row;
            if (id === list.this || known || pending.get(id) !== code || !key || !number || !code)
              return [];
            // A signed-out browser can show its code nowhere.
            if (signedOutSince(row)) return [];
            return [{ id, name, code, key, number, firstUsedAt }];
          })
          .sort((a, b) => Date.parse(b.firstUsedAt) - Date.parse(a.firstUsedAt));
  return {
    claims,
    rows,
    questions,
    own,
    empty: live !== null && list?.browsers.length === 0,
  } as const;
}

export const browserRead: Projection<
  string,
  ReturnType<typeof browsersView> & { readonly reading: boolean; readonly failure: string | null }
> = {
  name: "browserRead",
  keyOf: (id) => id,
  demand: (_read, orgId) => [otherWaitsDemand(orgId)],
  derive: (read, orgId) => {
    const fact = read.fact("hqBrowsers", orgId);
    const live = read.derived(liveBrowsers, orgId);
    const view =
      fact.kind === "known"
        ? browsersView(fact.value.list, live, fact.value.standing)
        : browsersView(null, live, null);
    return {
      ...view,
      reading: read.phase(browsersScope(orgId)) !== "live",
      failure: read.fault(browsersScope(orgId))?.message ?? null,
    };
  },
  equals: sameValue,
};
