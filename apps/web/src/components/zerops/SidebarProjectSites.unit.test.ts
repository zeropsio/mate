import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { stateElement } from "../../design/mount";
import { VERSION_COMMIT } from "../../design/sites.fixtures";
import sites from "../../design/sites.flow";

// witness: apps/web/src/components/zerops/SidebarProjectSites.tsx | versions: leases[mate.candidate.project.id]?.stageVersions, →
it("MN162: Sites shows the version the Mate's envelope names for its stage; breaks: the row is blank though the stage runs a known change", () => {
  const now = Date.now;
  Date.now = () => Date.parse("2026-11-28T10:00:00.000Z");
  try {
    expect(renderToStaticMarkup(stateElement(sites, "version"))).toContain(
      VERSION_COMMIT.slice(0, 7),
    );
  } finally {
    Date.now = now;
  }
});
