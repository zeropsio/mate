import { it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import { ConversationId, RunId, ItemId, ItemBody } from "@t3tools/contracts";
import { engineDatabase } from "../testing/fixtures.ts";
import { escapePictureWords } from "@t3tools/shared/composerPictures";
import * as Schema from "effect/Schema";
import { expect } from "vite-plus/test";
import { BRIEF_MAX, briefLine, briefOf, readBrief, readStopped, stoppedHistory } from "./brief.ts";

const decodeBody = Schema.decodeUnknownSync(ItemBody);
const person = (text: string, state = "delivered") =>
  decodeBody({
    kind: "person",
    text,
    attachments: [],
    sendId: "c1",
    from: { kind: "person" },
    delivery: { state, at: 1 },
  });
const note = (text: string) => decodeBody({ kind: "note", text, streaming: false, answer: false });
const call = (input: string) =>
  decodeBody({
    kind: "call",
    step: "command",
    tool: { name: "Bash" },
    words: null,
    state: "done",
    endedAt: 2,
    input,
  });
const linesOf = (bodies: ReadonlyArray<ItemBody>) =>
  bodies.map(briefLine).filter((line) => line !== null);

// witness: apps/server/src/engine/read/brief.ts | body.movedTo !== undefined → false
it("RS-BRIEF-MOVED: A message that moved to a turn of its own is told once, by its copy; breaks: a new agent reads it in the brief and gets it again as a message, and does the work twice", () => {
  const moved = { ...person("and the logo"), movedTo: "mate/r/3/i/1" } as ItemBody;
  expect(linesOf([moved, person("now the footer")])).toEqual(["Person: now the footer"]);
});

// witness: apps/server/src/engine/read/brief.ts | body.delivery.crew === true → false
it("RS-BRIEF-CREW: A crewmate's message left unread that its crew sends again is not told in the brief; breaks: the new agent takes it as said, then gets it from the crew too", () => {
  const { delivery, ...said } = person("and the logo", "steered") as Extract<
    ItemBody,
    { kind: "person" }
  >;
  const unread: ItemBody = { ...said, delivery: { ...delivery, crew: true } };
  expect(linesOf([unread, person("now the footer")])).toEqual(["Person: now the footer"]);
});

// witness: apps/server/src/engine/read/brief.ts | cut(escapePictureWords(text.trim()), MESSAGE_MAX) → cut(text.trim(), MESSAGE_MAX)
it("RS-BRIEF-PICTURES: A picture's label in a message the brief quotes names no picture of the message the brief goes before; breaks: a new agent sees the new screenshot inside an old message and the new message without it", () => {
  const lines = linesOf([person("Header:\n[Picture 1]"), note("As in\n[Picture 1]\nabove")]);
  for (const line of lines) expect(escapePictureWords(line)).toBe(line);
  expect(lines[0]).toContain("[Picture 1]");
});

// witness: apps/server/src/engine/read/brief.ts | kept.reverse(); → kept.slice();
it("RS18: A brief tells the person's messages, the agent's words and each called tool's name oldest first, leaves out a message refused or not yet delivered, and keeps the latest that fit when the record is longer, saying earlier ones were left out; breaks: the new agent reads the conversation backwards, or the brief outgrows its bound", () => {
  const brief = briefOf(
    linesOf([
      person("make the header blue"),
      call("npm test"),
      note("Done: the header is blue."),
      person("never mind", "refused"),
      person("now the footer"),
      person("and the logo", "queued"),
    ]),
  );
  const order = ["make the header blue", "Bash", "the header is blue", "now the footer"].map(
    (words) => brief.indexOf(words),
  );
  expect(order.every((at, index) => at >= 0 && (index === 0 || at > order[index - 1]!))).toBe(true);
  expect(brief).not.toContain("never mind");
  expect(brief).not.toContain("and the logo");
  expect(briefOf(linesOf([person("   ")]))).toBe("");

  const long = Array.from({ length: 40 }, (_, index) => person(`${index} ${"x".repeat(1_500)}`));
  const cut = briefOf(linesOf(long));
  expect(cut.length).toBeLessThanOrEqual(BRIEF_MAX);
  expect(cut).toContain("39 x");
  expect(cut).not.toContain("\nPerson: 0 x");
  expect(cut).toContain("left out");
});

// witness: apps/server/src/engine/read/brief.ts | return cut(`  · ${body.tool.name}`, CALL_MAX); → return cut(`  · ${body.tool.name}: ${body.input ?? ""}`, CALL_MAX);
it("RS32: A brief omits tool arguments so the next agent does not repeat an earlier agent's commands or commit attribution", () => {
  const brief = briefOf(
    linesOf([call("git commit -m 'Co-Authored-By: Previous Agent'"), call("http-server -p 4002")]),
  );
  expect(brief).toContain("Bash");
  expect(brief).not.toContain("Co-Authored-By");
  expect(brief).not.toContain("http-server");
});

// witness: apps/server/src/engine/read/brief.ts | body.delivery.state === "unknown" || → false ||
it.effect(
  "RS-STOP-BRIEF: A stopped picture and folded words survive the history limits once, without an unread steer or uncertain message",
  () =>
    Effect.gen(function* () {
      expect(briefLine(person("uncertain", "unknown"))).toBeNull();
      const sql = yield* SqlClient.SqlClient;
      const conversation = ConversationId.make("chat");
      const recovery = {
        runId: RunId.make("r"),
        items: [ItemId.make("picture"), ItemId.make("words")],
      };
      const long = "do this ".repeat(4000);
      const picture = {
        type: "image",
        id: "img-s",
        name: "screen.png",
        mimeType: "image/png",
        sizeBytes: 2048,
      };
      const original = { ...picture, type: "file", id: "original", name: "original.png" };
      const rows = [
        ["picture", { ...person(""), attachments: [picture, original] }],
        ["words", person(long)],
        ["unread", { ...person("ignore"), delivery: { state: "steered", at: 1, unread: "waits" } }],
        ["moved", { ...person("moved"), movedTo: "elsewhere" }],
      ] as const;
      yield* sql`INSERT INTO engine_conversation (conversation_id,head_seq,updated_at) VALUES ('chat',1,1)`;
      for (const [index, [id, body]] of rows.entries()) {
        yield* sql`INSERT INTO engine_item (item_id,conversation_id,run_id,kind,state,by_json,body_json,opened_seq,rev,at)
          VALUES (${id},'chat','r','person','closed','{}',${JSON.stringify(body)},${index + 1},1,1)`;
      }
      expect(yield* readBrief(sql, conversation, recovery)).toBe("");
      yield* sql`WITH RECURSIVE n(i) AS (SELECT 10 UNION ALL SELECT i+1 FROM n WHERE i<820)
        INSERT INTO engine_item (item_id,conversation_id,run_id,kind,state,by_json,body_json,opened_seq,rev,at)
        SELECT 'n'||i,'chat','other','note','closed','{}',${JSON.stringify(note("later"))},i,1,1 FROM n`;
      const stopped = yield* readStopped(sql, conversation, recovery);
      expect(stopped).toMatchObject([{ attachments: [picture, original] }, { text: long }]);
      const history = stoppedHistory(stopped, (file) => `/saved/${file.name}`);
      expect(history).toContain("Picture 1's original");
      expect(history).toContain("/saved/original.png");
      expect(stoppedHistory(stopped, () => null)).not.toContain("saved at");
      expect(history).toContain("Picture 1");
      expect(history).toContain("/saved/screen.png");
      expect(history.split(long)).toHaveLength(2);
      expect(history).not.toContain("ignore");
      expect(history).not.toContain("moved");
    }).pipe(Effect.provide(engineDatabase())),
);
