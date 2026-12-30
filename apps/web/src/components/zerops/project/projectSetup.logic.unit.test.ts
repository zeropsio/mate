import { accessTable } from "@t3tools/client-runtime/zerops/accessTable";
import { expect, it } from "vite-plus/test";

import { peopleCount } from "./projectSetup.logic";

// witness: apps/web/src/components/zerops/project/projectSetup.logic.ts | const lead = atLeast ? "At least " : ""; → const lead = "";
it('WPJ-PEOPLEWORDS: The project page\'s Who has access count says "At least" where the reader cannot see who opens one of its places; breaks: the count is only the people of the places it could read', () => {
  const person = (id: string, roleCode: string) => ({
    id,
    status: "ACTIVE",
    roleCode,
    user: { id, email: `${id}@example.com`, fullName: id },
  });
  const words = (hidden: boolean) =>
    peopleCount(
      accessTable({
        members: {
          known: true,
          status: "ready",
          refused: false,
          list: [person("bo", "OWNER"), person("eli", "ADMIN")],
        },
        projects: [
          { projectId: "stage", kind: "stage", mate: false, name: "Stage" },
          { projectId: "production", kind: "production", mate: false, hidden },
        ],
        grants: {
          stage: { grants: [], status: "ready" },
          production: { grants: [], status: "ready" },
        },
        owners: {},
        viewerUserId: "bo",
        pictures: {},
      }),
    )?.count;
  expect(words(false)).toBe("2");
  expect(words(true)).toBe("At least 2");
});
