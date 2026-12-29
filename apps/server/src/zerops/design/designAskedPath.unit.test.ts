import { assert, it } from "@effect/vitest";

import { designNamesIn, inCopies } from "./Designs.ts";

const ASKER = "c-asker";
const READER = "c-reader";
const asked = `Please draw your Add photos page for a 390 wide phone in /var/www/app-designs/.drawing/${ASKER}/design/cabin-nights/photos-phone.html (now only my empty frame with the header)`;

// witness: apps/server/src/zerops/design/Designs.ts |   `${PROJECT_HOME}/(?:\\${COPIES_FOLDER}/[^/\\s"'\\\\\`<>|;&(),]+/)?${DESIGNS_FOLDER}/([^/\\s"'\\\\\`<>|;&(),]+)`, →   `${PROJECT_HOME}/${DESIGNS_FOLDER}/([^/\\s"'\\\\\`<>|;&(),]+)`,
it("DG-ASKEDPATH: A page one conversation asks another for by its path in its own copy reaches the reader as that page in the reader's own copy where it has one, else in the project's design, and the answer back as the page in the asker's copy; words with no such path stand as they are; breaks: the asked agent waits ten minutes for a folder that is only at the asker's Mate", () => {
  assert.deepStrictEqual(designNamesIn(asked), ["cabin-nights"]);
  // The reader has its copy of the design: the page there.
  assert.include(
    inCopies(asked, READER, ["cabin-nights"]),
    `/var/www/app-designs/.drawing/${READER}/design/cabin-nights/photos-phone.html`,
  );
  // A design the reader never opened, and not here yet: the project's own folder.
  assert.include(
    inCopies(asked, READER, []),
    "/var/www/app-designs/design/cabin-nights/photos-phone.html",
  );
  assert.notInclude(inCopies(asked, READER, []), ASKER);
  // The answer back names the reader's copy: the asker reads it in its own.
  const answer = `Drawn in app-designs/.drawing/${READER}/design/cabin-nights/photos-phone.html.`;
  assert.strictEqual(
    inCopies(answer, ASKER, ["cabin-nights"]),
    `Drawn in app-designs/.drawing/${ASKER}/design/cabin-nights/photos-phone.html.`,
  );
  const plain = "Make the cabin page lighter, and look at /var/www/app/src/drawing/README.md";
  assert.deepStrictEqual([designNamesIn(plain), inCopies(plain, READER, [])], [[], plain]);
});
