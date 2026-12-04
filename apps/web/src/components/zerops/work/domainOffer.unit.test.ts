import type { AddressDomain } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { domainOffer } from "@t3tools/client-runtime/zerops/work/domainOffer";

// witness: packages/client-runtime/src/zerops/work/domainOffer.ts | if (!lacksOwnDomain || !manageAddresses) return "none"; → if (!lacksOwnDomain || manageAddresses) return "none";
it("WK95: A watched first release invites a manager to add a missing domain and Production links to pending domain setup", () => {
  const firstDomain = [
    [true, true, true, "ending"],
    [true, true, false, "line"],
    [true, false, true, "none"],
    [true, false, false, "none"],
    [false, true, true, "none"],
    [false, true, false, "none"],
    [false, false, true, "none"],
    [false, false, false, "none"],
  ] as const;
  for (const [lacksOwnDomain, manageAddresses, runEnded, offer] of firstDomain) {
    expect(domainOffer({ lacksOwnDomain, manageAddresses, runEnded, face: undefined })).toBe(offer);
  }

  const faces = {
    adding: "line",
    removing: "line",
    dns: "line",
    elsewhere: "line",
    certificate: "line",
    "certificate-failed": "line",
    live: "none",
  } as const satisfies Record<AddressDomain["face"], ReturnType<typeof domainOffer>>;
  for (const [face, offer] of Object.entries(faces)) {
    const routingFace = face as AddressDomain["face"];
    expect(
      domainOffer({
        lacksOwnDomain: false,
        manageAddresses: true,
        runEnded: true,
        face: routingFace,
      }),
    ).toBe(offer);
    expect(
      domainOffer({
        lacksOwnDomain: false,
        manageAddresses: false,
        runEnded: false,
        face: routingFace,
      }),
    ).toBe(offer);
  }
});
