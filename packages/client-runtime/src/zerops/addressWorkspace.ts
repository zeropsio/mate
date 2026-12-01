import { answersOf } from "./addressAnswers.ts";
import type { AppAddress, AppAddressesInput } from "./appAddresses.ts";
import { addressRoleTitle } from "./mateAddresses.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import { classicCopyRead } from "./serviceMap.ts";

export function workspaceAddresses(input: AppAddressesInput): ReadonlyArray<AppAddress> {
  const addresses: AppAddress[] = [];
  const place = "draft";
  const label = addressRoleTitle[place];
  for (const { projectId, name, sites, copies, deployments } of input.mates) {
    for (const site of sites) {
      const { service, url } = site;
      if (
        site.kind === "preview" ||
        site.kind === "tool" ||
        url === undefined ||
        !isBrowsableUrl(url)
      )
        continue;

      const branch = classicCopyRead(service, copies).branch || undefined;
      // Pool Drafts already have their own address. Sites has matched classic Drafts by checkout.
      if (site.kind === "draft" && branch === undefined) continue;

      const host = new URL(url).hostname;
      const address = {
        key: host,
        host,
        url,
        place,
        mate: { projectId, name },
        answers: answersOf({ place, projectId, service, host }, input),
      } as const;
      const deployment = deployments.get(service);
      if (site.kind === "draft") {
        const { repo, number } = site.change;
        const { title } = site.version;
        const tag = `#${number}`;
        addresses.push({
          ...address,
          kind: "draft",
          change: { repo, number },
          tab: `${label} ${tag}`,
          line: title ? [label, title, tag] : [label, tag],
          versionKey: JSON.stringify([repo, number, deployment]),
        });
      } else {
        const workingCopy = `${name}'s working copy`;
        addresses.push({
          ...address,
          kind: "workspace",
          tab: `${label} · ${name}`,
          line: branch === undefined ? [label, workingCopy] : [label, workingCopy, branch],
          versionKey: JSON.stringify([branch, deployment]),
        });
      }
    }
  }
  return addresses;
}
