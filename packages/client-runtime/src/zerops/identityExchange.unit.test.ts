import { expect, it } from "vite-plus/test";

import { exchangeAtMate, type TicketIdentity } from "./identityExchange.ts";
import { readMateDescriptor } from "./environments/descriptor.ts";
import { MINIMUM_MATE_SERVER_VERSION } from "./serverCompatibility.ts";

const ORIGIN = "https://mate-shop.prg1.zerops.app";

/** One exchange with `ticket`, and how many descriptor reads it made. */
async function exchangeWith(ticket: TicketIdentity | null) {
  let reads = 0;
  const answer = await exchangeAtMate(
    {
      readDescriptor: async () => {
        reads += 1;
        const read = readMateDescriptor({
          environmentId: "env-read",
          label: "Read",
          platform: { os: "linux", arch: "x64" },
          serverVersion: MINIMUM_MATE_SERVER_VERSION,
          capabilities: { repositoryIdentity: true },
          zerops: { projectId: "project", identity: "ok" },
        });
        if (read === null) throw new Error("descriptor fixture does not decode");
        return read;
      },
      ticket: Promise.resolve(ticket),
    },
    ORIGIN,
    { reason: "user", orgId: "org", projectId: "project" },
  );
  return { answer, reads };
}

// witness: packages/client-runtime/src/zerops/identityExchange.ts | ...(ticketed === null ? {} : { descriptorAfterLink: true as const }), → ...{},
it("ZV-TICKET-FACTS: A Mate ticket that names the Mate's environment, server version and label at the dialled origin answers the exchange without reading the descriptor, which is read once the socket opens; a server below the floor is still refused, and a ticket for another origin or without those facts leaves the descriptor read first; breaks: every connection waits on the Mate's descriptor before its socket opens", async () => {
  const named = {
    origin: ORIGIN,
    environmentId: "env-ticket",
    serverVersion: MINIMUM_MATE_SERVER_VERSION,
    label: "Shop",
  };
  const fromTicket = await exchangeWith(named);
  expect(fromTicket.reads).toBe(0);
  if (!fromTicket.answer.ok) throw new Error("the ticket's exchange failed");
  expect(fromTicket.answer.environmentId).toBe("env-ticket");
  expect(fromTicket.answer.descriptorAfterLink).toBe(true);
  expect(fromTicket.answer.descriptor.update).toEqual({ read: "pending" });

  const old = await exchangeWith({ ...named, serverVersion: "0.0.0" });
  expect(old.answer.ok ? null : old.answer.failure).toEqual({
    class: "refusal",
    reason: { kind: "version" },
  });

  for (const ticket of [
    { ...named, origin: "https://mate-other.prg1.zerops.app" },
    { origin: ORIGIN },
    null,
  ]) {
    const read = await exchangeWith(ticket);
    expect(read.reads).toBe(1);
    expect(read.answer.ok && read.answer.environmentId).toBe("env-read");
    expect(read.answer.ok && read.answer.descriptorAfterLink).toBeUndefined();
  }
});
