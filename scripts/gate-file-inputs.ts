import { Visitor } from "oxc-parser";

// Repository-relative filesystem inputs join the import graph without traversing their imports.
// An empty declaration means the test reads only disposable files, not checkout inputs.
export const fileReadInputs: Readonly<Record<string, ReadonlyArray<string>>> = {
  "apps/desktop/src/latest.test.ts": ["apps/web/public/install-mac.sh"],
  "apps/server/src/attachments/attachments.unit.test.ts": [],
  "apps/server/src/assets/assetUrl.unit.test.ts": [],
  "apps/server/src/atomicWrite.unit.test.ts": [],
  "apps/server/src/auth/auth.unit.test.ts": [],
  "apps/server/src/engine/pump/claudeSteerTaken.unit.test.ts": [],
  "apps/server/src/engine/read/runTiming.unit.test.ts": [],
  "apps/server/src/keybindings.unit.test.ts": [],
  "apps/server/src/serverSettingsBroken.unit.test.ts": [],
  "apps/server/src/serverSettingsEdits.unit.test.ts": [],
  "apps/server/src/serverSettingsLegacyFile.unit.test.ts": [],
  "apps/server/src/mateServing.unit.test.ts": [],
  "apps/server/src/provider/adapters/unread.unit.test.ts": [],
  "apps/server/src/provider/launch/launch.unit.test.ts": [],
  "apps/server/src/terminal/terminalsOfOwner.unit.test.ts": [],
  "apps/server/src/vcs/gitExecutionPolicy.unit.test.ts": ["apps/server/src/**/*.{ts,tsx}"],
  "apps/server/src/vcs/gitExecutionPolicy.test.ts": [],
  "apps/server/src/workspace/workspace.unit.test.ts": [],
  "apps/server/src/zerops/ZeropsAgentLogin.unit.test.ts": [],
  "apps/server/src/zerops/automation/automation.unit.test.ts": [],
  "apps/server/src/zerops/computer/computer.unit.test.ts": [],
  "apps/server/src/zerops/computer/entry.unit.test.ts": [],
  "apps/server/src/zerops/computer/host/allowed.test.ts": [],
  "apps/server/src/zerops/computer/host/device.test.ts": [],
  "apps/server/src/zerops/computer/host/hands.test.ts": [],
  "apps/server/src/zerops/computer/host/level.test.ts": [],
  "apps/server/src/zerops/computer/host/loan.test.ts": [],
  "apps/server/src/zerops/computer/host/program.test.ts": [],
  "apps/server/src/zerops/computer/host/way.test.ts": ["apps/computer-tunnel/dial.go"],
  "apps/server/src/zerops/computer/setupScripts.unit.test.ts": [
    "apps/web/public/computer.sh",
    "apps/web/public/computer.ps1",
  ],
  "apps/server/src/zerops/computer/stop.test.ts": [],
  "apps/server/src/zerops/computer/turnsAsked.helpers.unit.test.ts": [],
  "apps/server/src/zerops/computer/turnsAsked.unit.test.ts": [],
  "apps/server/src/zerops/credentials/credentials.unit.test.ts": [],
  "apps/server/src/zerops/crew/CrewHome.unit.test.ts": [],
  "apps/server/src/zerops/crew/CrewKeepsWork.test.ts": [],
  "apps/server/src/zerops/design/Designs.unit.test.ts": [],
  "apps/server/src/zerops/design/designAgentsLook.unit.test.ts": [],
  "apps/server/src/zerops/design/designCopyPut.unit.test.ts": [],
  "apps/server/src/zerops/design/designCopyFiles.unit.test.ts": [],
  "apps/server/src/zerops/design/designCopyRecord.unit.test.ts": [],
  "apps/server/src/zerops/design/designDayAgain.unit.test.ts": [],
  "apps/server/src/zerops/design/designDraftOf.unit.test.ts": [],
  "apps/server/src/zerops/design/designFolderUnread.unit.test.ts": [],
  "apps/server/src/zerops/design/designFolderWrite.unit.test.ts": [],
  "apps/server/src/zerops/design/designGoneAnew.unit.test.ts": [],
  "apps/server/src/zerops/design/designListWaits.unit.test.ts": [],
  "apps/server/src/zerops/design/designMerge.unit.test.ts": [],
  "apps/server/src/zerops/design/designNameTaken.unit.test.ts": [],
  "apps/server/src/zerops/design/designNamesFollow.unit.test.ts": [],
  "apps/server/src/zerops/design/designNewInCopy.unit.test.ts": [],
  "apps/server/src/zerops/design/designPageAnew.unit.test.ts": [],
  "apps/server/src/zerops/design/designRecord.unit.test.ts": [],
  "apps/server/src/zerops/design/designRestart.unit.test.ts": [],
  "apps/server/src/zerops/design/designTellAgain.unit.test.ts": [],
  "apps/server/src/zerops/design/designTold.unit.test.ts": [],
  "apps/server/src/zerops/design/designUndoTurned.unit.test.ts": [],
  "apps/server/src/zerops/design/designWholeWrite.unit.test.ts": [],
  "apps/server/src/zerops/heldTokens.unit.test.ts": [],
  "apps/server/src/zerops/hqLink/hqLink.unit.test.ts": [],
  "apps/server/src/zerops/keptFile.unit.test.ts": [],
  "apps/server/src/zerops/loaderUpdateView.unit.test.ts": [],
  "apps/server/src/zerops/mateUpdateDatabase.unit.test.ts": [],
  "apps/server/src/zerops/zeropsApi.unit.test.ts": ["apps/server/src/**/*.{ts,tsx}"],
  "apps/server/src/zerops/zcp/zcpPictures.unit.test.ts": [],
  "apps/server/src/zerops/zeropsTasks.unit.test.ts": [],
  "apps/server/src/zerops/zcp/zcpStatus.unit.test.ts": [],
  "apps/web/src/lib/packAssets.unit.test.ts": [],
  "apps/web/src/styles/foundation.unit.test.ts": [
    "apps/web/src/styles/foundation.css",
    "apps/web/src/**/*.{ts,tsx}",
  ],
  "packages/client-runtime/src/data/__fixtures__/recorded.ts": [
    "packages/client-runtime/src/data/__fixtures__/recordings/**/*.json",
  ],
  "packages/client-runtime/src/data/adapters/hq.unit.test.ts": ["scripts/data-paths-ledger.json"],
  "packages/client-runtime/src/zerops/platformStatus.unit.test.ts": [
    "packages/client-runtime/src/zerops/__fixtures__/runs-cases.json",
  ],
  "packages/client-runtime/src/zerops/refusalWords.unit.test.ts": [
    "packages/client-runtime/src/data/__fixtures__/recordings/mate-hq/refusals.json",
    "packages/client-runtime/src/zerops/hq/refusals.ts",
  ],
  "scripts/check-owner-map.unit.test.ts": [],
  "scripts/deploy-web.unit.test.ts": [],
  "scripts/hq-ref.ts": [".mate-hq-ref"],
  "scripts/unit-memory.unit.test.ts": [],
  "scripts/web-headers.unit.test.ts": ["zerops.yml", "infra/web/nginx/*.conf"],
  "scripts/action-pins.unit.test.ts": [".github/workflows/*.yml"],
};

// Inspect calls, not source text: comments and scripts held in strings are not filesystem reads.
export function hasFileReads(program: Parameters<Visitor["visit"]>[0]): boolean {
  let reads = false;
  const methods = new Set([
    "readFile",
    "readFileSync",
    "readFileString",
    "readDirectory",
    "readdir",
    "readdirSync",
    "createReadStream",
  ]);
  const aliases = new Set<string>();
  new Visitor({
    ImportDeclaration(node) {
      if (!["node:fs", "node:fs/promises", "fs", "fs/promises"].includes(node.source.value)) return;
      for (const specifier of node.specifiers) {
        if (
          specifier.type === "ImportSpecifier" &&
          methods.has(
            specifier.imported.type === "Identifier"
              ? specifier.imported.name
              : specifier.imported.value,
          )
        )
          aliases.add(specifier.local.name);
      }
    },
    CallExpression(node) {
      const callee = node.callee;
      if (callee.type === "Identifier" && (methods.has(callee.name) || aliases.has(callee.name)))
        reads = true;
      if (callee.type === "MemberExpression") {
        const property = callee.property;
        const name =
          property.type === "Identifier"
            ? property.name
            : property.type === "Literal"
              ? property.value
              : undefined;
        if (typeof name === "string" && methods.has(name)) reads = true;
      }
    },
  }).visit(program);
  return reads;
}
