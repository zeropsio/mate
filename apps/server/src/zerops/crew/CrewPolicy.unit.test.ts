import { expect, it } from "vite-plus/test";

import { shellQuote } from "../ZeropsWorkspaceAccess.ts";
import { crewLane } from "./CrewDefinition.ts";
import {
  crewExactCommandRule,
  crewmateShows,
  crewUnlistedTools,
  decideCrewTool,
  MATE_CAN,
  type LiveGateContext,
} from "./CrewPolicy.ts";
import { crewReadable } from "./crewReadable.ts";
import { showOnDevCommand, showOnDevScript } from "./crewShowOnDev.ts";

const lane = crewLane(
  { host: "appdev", mountPath: "/var/www/appdev", remotePath: "/var/www" },
  { crew: "main", handle: "backend" },
);

/** Symlinks the fake filesystem resolves, longest prefix first. */
const SYMLINKS: ReadonlyArray<readonly [string, string]> = [
  ["/var/www/appdev/.crew/main-backend/escape", "/var/www/appdev/src"],
  ["/var/www/appdev/.crew/main-backend/crewfiles", "/var/www/.mate/crew/game"],
  ["/var/www/appdev/.crew/main-backend/sneaky", "/var/www/appdev/.crew/main-backend/.git"],
  ["/var/www/appdev/docs-link", "/var/www/appdev/.crew/main-backend/docs"],
  ["/var/www/app-designs/design/checkout/app", "/var/www/appdev/src"],
];
const realpath = (path: string): string => {
  for (const [link, target] of SYMLINKS) {
    if (path === link || path.startsWith(`${link}/`)) return target + path.slice(link.length);
  }
  return path;
};

const writer: LiveGateContext = {
  kind: "live",
  member: {
    crew: "main",
    handle: "backend",
    kind: "writer",
    lane,
    crewPort: 3001,
    env: { DATABASE_URL: "postgres://db/backend" },
  },
  foreignMigrations: ["db/migrations/**"],
  codeRoot: "/var/www",
  home: "/home/zerops",
  realpath,
  entriesOf: () => [],
  workspaceRoot: "/var/www",
  turn: "work",
  holdsClaim: false,
  payloadTimeoutSeconds: 600,
};
const reader: LiveGateContext = {
  ...writer,
  member: { crew: "main", handle: "erik", kind: "reader", env: {} },
  foreignMigrations: [],
};
const lead: LiveGateContext = {
  ...reader,
  member: { crew: "main", handle: "lead", kind: "lead", env: {} },
};
const decision = (ctx: LiveGateContext, toolName: string, input: Record<string, unknown>) =>
  decideCrewTool(ctx, { toolName, input });

// witness: apps/server/src/zerops/crew/crewReadable.ts | return entry.name.startsWith(".") ? { hidden: → return entry.root === roots.codeRoot && entry.name.startsWith(".") ? { hidden:
it("CM-READSALIKE: A crewmate of any kind reads a folder of the Mate's home with no dot before its name, where files for the crew are put, and never the agents' sign-ins, zcp's state, the kept pictures or the home itself, and the sandbox of an agent that reads with commands is given the same folders and the same closed ones; breaks: a file put there for the crew opens for a crewmate on one agent and not on another, or one of them reads a sign-in", () => {
  const files = [
    "/home/zerops/swing/players/hops.mjs",
    "/home/zerops/.codex/auth.json",
    "/home/zerops/swing/../.claude/.credentials.json",
    "/var/www/.zcp/pictures/shot-3.png",
    "/var/www/appdev/src/app.ts",
  ];
  const reads = (ctx: LiveGateContext) =>
    files.filter((file) => decision(ctx, "Read", { file_path: file }).kind === "allow");
  const open = [files[0], files[4]];
  expect([reads(writer), reads(reader), reads(lead)]).toEqual([open, open, open]);
  expect(decision(reader, "Grep", { pattern: "x", path: "/home/zerops" }).kind).toBe("deny");
  const held: Readonly<Record<string, ReadonlyArray<string>>> = {
    "/var/www": [".zcp", "appdev", "AGENTS.md"],
    "/home/zerops": [".codex", "swing", ".claude"],
  };
  expect(crewReadable(reader, (folder) => held[folder] ?? [])).toEqual({
    under: ["/var/www", "/home/zerops"],
    never: ["/var/www/.zcp", "/home/zerops/.codex", "/home/zerops/.claude"],
  });
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | if (!paths.some((path) => inMateHome(path, ctx))) return undefined; → if (paths.length > 0) return undefined;
it("CM-HOMEREAD: A builder's plain command that only reads a file of the Mate's home runs there, as plain words, while one that also names what is closed is refused and any other command runs on its service; breaks: a builder whose agent reads with commands looks for the file on its service and finds none", () => {
  const runs = (command: string) => {
    const answer = decision(writer, "Bash", { command });
    return answer.kind === "deny" ? "refused" : (answer.updatedInput?.command ?? "as it is");
  };
  expect([
    runs("cat /home/zerops/swing/notes.md"),
    runs('grep -n "hop back" /home/zerops/swing/notes.md'),
    runs("cat /home/zerops/swing/notes.md /home/zerops/.codex/auth.json"),
    runs("cat /home/zerops/swing/../.codex/auth.json /home/zerops/swing/notes.md"),
    String(runs("rm /home/zerops/swing/notes.md")).startsWith(`zcp run ${lane.host}`),
    String(runs("cat src/app.ts")).startsWith(`zcp run ${lane.host}`),
  ]).toEqual([
    "as it is",
    "grep -n 'hop back' /home/zerops/swing/notes.md",
    "refused",
    "refused",
    true,
    true,
  ]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | if (hasGitSegment(path)) return → if (path.endsWith("/.git")) return
it("CM43: A crewmate reads and searches only inside the services' trees, the crewmates' copies and the plain folders of the Mate's home: the crew home, zcp's state, the rest of the agents' homes, /proc and Git's internals are refused, through a symlink or .. too, and a search with no path or with an absolute pattern outside them is refused", () => {
  expect(decision(reader, "Read", { file_path: "/var/www/appdev/src/app.ts" }).kind).toBe("allow");
  expect(
    decision(reader, "Read", { file_path: "/var/www/appdev/.crew/main-backend/src/app.ts" }).kind,
  ).toBe("allow");
  expect(decision(reader, "Read", { file_path: "/var/www/appdev/docs-link/a.md" }).kind).toBe(
    "allow",
  );
  expect(decision(reader, "Read", { file_path: "/var/www/.mate/crew/game/brief.md" }).kind).toBe(
    "deny",
  );
  expect(
    decision(writer, "Read", { file_path: "/var/www/appdev/.crew/main-backend/crewfiles/brief.md" })
      .kind,
  ).toBe("deny");
  expect(decision(reader, "Read", { file_path: "/var/www/.zcp/state.json" }).kind).toBe("deny");
  expect(decision(reader, "Read", { file_path: "/home/zerops/.claude/settings.json" }).kind).toBe(
    "deny",
  );
  expect(decision(reader, "Read", { file_path: "/home/zerops/.codex/auth.json" }).kind).toBe(
    "deny",
  );
  expect(decision(reader, "Read", { file_path: "/home/zerops/.t3/state.sqlite" }).kind).toBe(
    "deny",
  );
  expect(decision(reader, "Read", { file_path: "/proc/1/environ" }).kind).toBe("deny");
  expect(
    decision(reader, "Read", { file_path: "/home/zerops/.claude/projects/-var-www/5f1c.jsonl" })
      .kind,
  ).toBe("deny");
  for (const outside of [
    "/home/zerops/.gemini/settings.json",
    "/home/zerops/.cursor/cli-config.json",
    "/tmp/antigravity/session.log",
    "/etc/passwd",
    "/var/www/.cursor/cli.json",
  ]) {
    expect([outside, decision(reader, "Read", { file_path: outside }).kind]).toEqual([
      outside,
      "deny",
    ]);
  }
  expect(decision(reader, "Read", { file_path: "/var/www/AGENTS.md" }).kind).toBe("allow");
  expect(decision(reader, "Read", { file_path: "/var/www/appdev/.git/config" }).kind).toBe("deny");
  expect(
    decision(writer, "Read", { file_path: "/var/www/appdev/.crew/main-backend/sneaky/HEAD" }).kind,
  ).toBe("deny");
  expect(
    decision(reader, "Read", { file_path: "/var/www/appdev/../.mate/crew/game/brief.md" }).kind,
  ).toBe("deny");
  expect(decision(reader, "Read", {}).kind).toBe("deny");
  expect(
    decision(reader, "Grep", { pattern: "TODO", path: "/var/www/appdev/.crew/main-backend" }).kind,
  ).toBe("allow");
  expect(decision(reader, "Grep", { pattern: "TODO", path: "/var/www" }).kind).toBe("deny");
  expect(decision(reader, "Grep", { pattern: "TODO" }).kind).toBe("deny");
  expect(decision(reader, "Glob", { pattern: "**/*.ts", path: "/var/www/appdev/src" }).kind).toBe(
    "allow",
  );
  const globs = (pattern: string) =>
    decision(reader, "Glob", { pattern, path: "/var/www/appdev/src" }).kind;
  expect([
    globs("/var/www/appdev/.crew/main-backend/**/*.ts"),
    globs("/etc/hosts*"),
    globs("//home/zerops/.claude/**"),
    globs("/var/www/.mate/*"),
    globs("/var/www/app*/**"),
    globs("/var/www/appdev/../.zcp/**"),
    globs("/var/www/appdev/.crew/main-backend/crewfiles/*"),
  ]).toEqual(["allow", "deny", "deny", "deny", "deny", "deny", "deny"]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | hasGitSegment(pattern) → pattern.startsWith(".git/")
it("CM-GITGLOB: A reader cannot list Git internals through a glob under an allowed root, even after a wildcard or through a directory link", () => {
  const path = "/var/www/appdev";
  for (const [pattern, expected] of [
    [".git/**", "deny"],
    ["**/.git/refs/*", "deny"],
    ["/var/www/appdev/*/.git/**", "deny"],
    [".crew/main-backend/sneaky/*", "deny"],
    ["**/.gitignore", "allow"],
    [".github/**/*.yml", "allow"],
  ] as const) {
    expect(decision(reader, "Glob", { path, pattern }).kind, pattern).toBe(expected);
  }
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | !isWithin(paths.lexical, lane.mountDir) || !isWithin(paths.real, lane.mountDir) → !isWithin(paths.lexical, lane.mountDir)
it("CM44: A writer changes code only inside its own copy, never in the Mate's tree, another crewmate's copy or migrations, its copy's .git, or through a symlink or .. out of it, and a reader and the lead change no file", () => {
  const inCopy = "/var/www/appdev/.crew/main-backend";
  expect(decision(writer, "Write", { file_path: `${inCopy}/src/api.ts`, content: "x" }).kind).toBe(
    "allow",
  );
  expect(decision(writer, "Edit", { file_path: `${inCopy}/src/api.ts` }).kind).toBe("allow");
  expect(decision(writer, "MultiEdit", { file_path: `${inCopy}/src/api.ts` }).kind).toBe("allow");
  expect(decision(writer, "NotebookEdit", { notebook_path: `${inCopy}/nb.ipynb` }).kind).toBe(
    "allow",
  );
  expect(decision(writer, "Write", { file_path: `${inCopy}/migrations/001.sql` }).kind).toBe(
    "allow",
  );
  expect(decision(writer, "Write", { file_path: "/var/www/appdev/src/api.ts" }).kind).toBe("deny");
  expect(decision(writer, "Edit", { file_path: "/var/www/appdev/.crew/frontend/a.ts" }).kind).toBe(
    "deny",
  );
  expect(decision(writer, "Write", { file_path: `${inCopy}/escape/api.ts` }).kind).toBe("deny");
  expect(decision(writer, "Write", { file_path: `${inCopy}/crewfiles/brief.md` }).kind).toBe(
    "deny",
  );
  expect(decision(writer, "Write", { file_path: "/var/www/appdev/docs-link/a.md" }).kind).toBe(
    "deny",
  );
  expect(decision(writer, "Write", { file_path: `${inCopy}/../frontend/a.ts` }).kind).toBe("deny");
  expect(decision(writer, "Write", { file_path: `${inCopy}/.git` }).kind).toBe("deny");
  expect(decision(writer, "Write", { file_path: `${inCopy}/db/migrations/002.sql` }).kind).toBe(
    "deny",
  );
  expect(decision(writer, "Edit", { file_path: `${inCopy}/db/migrations/v2/003.sql` }).kind).toBe(
    "deny",
  );
  expect(decision(writer, "Edit", { file_path: `${inCopy}/db/migrations.md` }).kind).toBe("allow");
  expect(decision(reader, "Write", { file_path: `${inCopy}/a.ts` }).kind).toBe("deny");
  expect(decision(lead, "Edit", { file_path: `${inCopy}/a.ts` }).kind).toBe("deny");
  expect(decision(reader, "NotebookEdit", { notebook_path: `${inCopy}/nb.ipynb` }).kind).toBe(
    "deny",
  );
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | if (drawn(paths.lexical) && drawn(paths.real)) → if (drawn(paths.lexical))
it("CM-DRAWS: A builder writes the files of the project's designs, which are in no copy, and nothing beside a design, in its Git or out of it through a symlink, while a reader and the lead draw nothing; breaks: a builder asked for a screen is refused and leaves it in the code, or a link in a design lets it change the Mate's own tree", () => {
  const home = "/var/www/app-designs";
  const writes = (ctx: LiveGateContext, path: string) =>
    decision(ctx, "Write", { file_path: path, content: "x" }).kind;
  expect([
    writes(writer, `${home}/design/checkout/home.html`),
    writes(writer, `${home}/design/checkout/parts/plan-card.html`),
    writes(writer, `${home}/guide.md`),
    writes(writer, `${home}/design/loose.html`),
    writes(writer, `${home}/design/checkout/../../guide.md`),
    writes(writer, `${home}/design/checkout/.git/config`),
    writes(writer, `${home}/design/checkout/app/api.ts`),
    writes(reader, `${home}/design/checkout/home.html`),
    writes(lead, `${home}/design/checkout/home.html`),
  ]).toEqual(["allow", "allow", "deny", "deny", "deny", "deny", "deny", "deny", "deny"]);
  expect(decision(reader, "Read", { file_path: `${home}/design/checkout/home.html` }).kind).toBe(
    "allow",
  );
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | if (ZCP_CREW_READ_TOOLS.has(tool)) return allow; → if (ctx.member.kind === "reader" && ZCP_CREW_READ_TOOLS.has(tool)) return allow;
it("CM45: A crewmate uses only zcp's read-only tools and the workflow's status: a deploy, a workflow start, a mutating zcp tool, a tool nobody listed and another MCP server's tool are refused", () => {
  expect(decision(reader, "mcp__zerops__zerops_logs", { serviceHostname: "appdev" }).kind).toBe(
    "allow",
  );
  expect(decision(lead, "mcp__zerops__zerops_discover", {}).kind).toBe("allow");
  expect(decision(writer, "mcp__zerops__zerops_knowledge", { query: "nodejs" }).kind).toBe("allow");
  expect(decision(writer, "mcp__zerops__zerops_workflow", { action: "status" }).kind).toBe("allow");
  expect(decision(writer, "mcp__zerops__zerops_observe", { action: "status" }).kind).toBe("allow");
  expect(decision(writer, "mcp__zerops__zerops_workflow", { action: "start" }).kind).toBe("deny");
  expect(decision(writer, "mcp__zerops__zerops_deploy", { targetService: "appstage" }).kind).toBe(
    "deny",
  );
  expect(decision(writer, "mcp__zerops__zerops_manage", { action: "restart" }).kind).toBe("deny");
  expect(decision(writer, "mcp__t3-code__browser_open", {}).kind).toBe("deny");
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | if (words === undefined || words[zcp ? 2 : 1] !== lane.host) return "refused"; → if (words === undefined) return "refused";
it("CM46: A writer's command runs in its own copy on its own service through zcp run: a zcp run command to that service, an ssh one older guidance teaches or a plain command, its mount paths made the host's, is rewritten to zcp run in its copy, and a zcp run to that service inside a longer line is taken off, as the line already runs there; one to another host, with options or with no command, anywhere in a line, and an ssh one after a second command or through an unquoted expansion is refused, and a reader and the lead run no command; breaks: a crewmate's command runs over plain ssh, under the container's SSH task limit, or its zcp run runs on the host, where zcp is not installed", () => {
  const laneNpmTest =
    "zcp run appdev sh -c 'cd /var/www/.crew/main-backend && CREW_PORT=3001 DATABASE_URL=postgres://db/backend timeout 600 sh -c '\\''npm test'\\'''";
  const rewritten = (command: string) => {
    const decided = decision(writer, "Bash", { command });
    return decided.kind === "allow" ? (decided.updatedInput?.command ?? command) : decided.kind;
  };
  expect([
    rewritten("zcp run appdev npm test"),
    rewritten("zcp run appdev -- npm test"),
    rewritten("zcp run appdev sh -c 'cd /var/www && npm test'"),
    rewritten(laneNpmTest),
  ]).toEqual([laneNpmTest, laneNpmTest, laneNpmTest, laneNpmTest]);
  // zcp's guidance teaches zcp run inside a longer line too: the line runs on the host, zcp's runs taken off.
  expect([
    rewritten(
      "cd /var/www/appdev/.crew/main-backend && ls; zcp run appdev sh -c 'npm test'; sleep 2; zcp run appdev -- git status",
    ),
    rewritten("zcp run appdev npm test && zcp run appdev git status"),
    rewritten("echo 'zcp run apidev ls'"),
  ]).toEqual([
    "zcp run appdev sh -c 'cd /var/www/.crew/main-backend && CREW_PORT=3001 DATABASE_URL=postgres://db/backend timeout 600 sh -c '\\''cd /var/www/.crew/main-backend && ls; sh -c '\\''\\'\\'''\\''npm test'\\''\\'\\'''\\''; sleep 2; git status'\\'''",
    "zcp run appdev sh -c 'cd /var/www/.crew/main-backend && CREW_PORT=3001 DATABASE_URL=postgres://db/backend timeout 600 sh -c '\\''npm test && git status'\\'''",
    "zcp run appdev sh -c 'cd /var/www/.crew/main-backend && CREW_PORT=3001 DATABASE_URL=postgres://db/backend timeout 600 sh -c '\\''echo '\\''\\'\\'''\\''zcp run apidev ls'\\''\\'\\'''\\'''\\'''",
  ]);
  expect([
    rewritten("ls; zcp run apidev npm test"),
    rewritten("zcp run appdev ls; zcp run apidev ls"),
    rewritten("cd /tmp && zcp run -q appdev ls"),
    rewritten("ls && zcp run appdev"),
  ]).toEqual(["deny", "deny", "deny", "deny"]);
  expect([
    rewritten("zcp run apidev npm test"),
    rewritten("zcp run appdev"),
    rewritten("zcp run -q appdev ls"),
    rewritten("zcp run appdev ls && rm -rf /var/www/.mate"),
  ]).toEqual(["deny", "deny", "deny", "deny"]);
  expect(
    decideCrewTool(writer, {
      toolName: "Bash",
      input: { command: 'ssh appdev "cd /var/www && npm test"' },
    }),
  ).toEqual({
    kind: "allow",
    updatedInput: {
      command:
        "zcp run appdev sh -c 'cd /var/www/.crew/main-backend && CREW_PORT=3001 DATABASE_URL=postgres://db/backend timeout 600 sh -c '\\''npm test'\\'''",
    },
  });
  expect(
    decideCrewTool(writer, {
      toolName: "Bash",
      input: { command: "cd /var/www/appdev && ls /var/www/appdev/.crew/main-backend/src | head" },
    }),
  ).toEqual({
    kind: "allow",
    updatedInput: {
      command:
        "zcp run appdev sh -c 'cd /var/www/.crew/main-backend && CREW_PORT=3001 DATABASE_URL=postgres://db/backend timeout 600 sh -c '\\''ls /var/www/.crew/main-backend/src | head'\\'''",
    },
  });
  expect(decision(writer, "Bash", { command: 'ssh apidev "npm test"' }).kind).toBe("deny");
  expect(decision(writer, "Bash", { command: 'ssh -o ProxyCommand=x appdev "ls"' }).kind).toBe(
    "deny",
  );
  expect(
    decision(writer, "Bash", { command: 'ssh appdev "ls" && rm -rf /var/www/.mate' }).kind,
  ).toBe("deny");
  expect(decision(writer, "Bash", { command: "ssh appdev $(cat x)" }).kind).toBe("deny");
  expect(decision(writer, "Bash", { command: "ssh appdev" }).kind).toBe("deny");
  expect(decision(reader, "Bash", { command: 'ssh appdev "ls"' }).kind).toBe("deny");
  expect(decision(lead, "Bash", { command: 'ssh appdev "ls"' }).kind).toBe("deny");
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | const ahead = BEFORE_A_COMMAND.exec(text.slice(index)); → const ahead = null as RegExpExecArray | null;
it("CM-INNERRUN: A zcp run to a writer's own service is taken off wherever it starts a command, in a loop, in a condition, behind a timeout or below a file written in the same call, and one to another host there is refused; breaks: the call runs on the builder's container, where zcp holds no lease, and the builder is told that its own container is not its own", () => {
  const quoted = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;
  const inCopy = (payload: string) =>
    `zcp run appdev sh -c ${quoted(`cd /var/www/.crew/main-backend && CREW_PORT=3001 DATABASE_URL=postgres://db/backend timeout 600 sh -c ${quoted(payload)}`)}`;
  const runs = (command: string) => {
    const decided = decision(writer, "Bash", { command });
    return decided.kind === "allow" ? (decided.updatedInput?.command ?? command) : decided.kind;
  };
  const file =
    "cat > notes.txt <<'E'\n# Tilly's hat (and Nell's\nzcp run appdev is only text here\nE\n";
  expect([
    runs("for k in 1 2; do zcp run appdev npm test; done"),
    runs("if zcp run appdev true; then echo here; else zcp run appdev ls; fi"),
    runs("timeout -k 5 175 zcp run appdev sh -c 'npm test'"),
    runs(`${file}sleep 1; zcp run appdev npm test`),
    runs("sh <<'E'\nzcp run appdev npm test\nE"),
  ]).toEqual([
    inCopy("for k in 1 2; do npm test; done"),
    inCopy("if true; then echo here; else ls; fi"),
    inCopy("timeout -k 5 175 sh -c 'npm test'"),
    inCopy(`${file}sleep 1; npm test`),
    inCopy("sh <<'E'\nnpm test\nE"),
  ]);
  expect([
    runs("for k in 1 2; do zcp run apidev npm test; done"),
    runs(`${file}zcp run apidev npm test`),
  ]).toEqual(["deny", "deny"]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | if (writes || word.redirect === ">") { → if (word.redirect === ">") {
it("CM70: A writer's command reads anywhere but changes only its copy or /tmp: a path in the service's tree outside the copy, absolute or climbing with .., is refused unless a reading program only reads it, a cd goes only within the copy or /tmp, a here-document's content is not taken for paths unless a shell reads it, and Git's internals stay refused", () => {
  const run = (payload: string) =>
    decision(writer, "Bash", { command: `zcp run appdev sh -c ${shellQuote(payload)}` }).kind;
  expect([
    run("cat /var/www/src/app.ts"),
    run("ls /var/www/.crew/frontend ../../node_modules"),
    run("grep -rn useBox ../../node_modules/@scope/box | head -5"),
    run("cd apps/web/src && ls ../../../libs && cat ../main.ts > /tmp/main.ts"),
    run("python3 - <<'EOF'\nopen('../../generated/usage.json').read()\nEOF"),
    run('cat > apps/web/a.css <<EOF\n@source "../../../../libs/ui";\nEOF'),
    run("cd /tmp/walk && node walk.mjs"),
  ]).toEqual(["allow", "allow", "allow", "allow", "allow", "allow", "allow"]);
  expect([
    run("rm -rf ../../src"),
    run("echo x > /var/www/src/app.ts"),
    run("sed -i s/a/b/ ../frontend/a.ts"),
    run("find /var/www/src -name '*.ts' -delete"),
    run("npm test && cd /var/www && ls"),
    run("cd .. && ls"),
    run("cd apps && cd ../.. && ls"),
    run("sh <<'EOF'\nrm -rf /var/www/src\nEOF"),
    run("cat .git/config"),
  ]).toEqual(["deny", "deny", "deny", "deny", "deny", "deny", "deny", "deny", "deny"]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | const named = payload.replace(LEAVES_GIT_OUT, " "); → const named = payload;
it("CM-LEAVESGITOUT: A writer's search that leaves Git's folder out runs, and a command that names the folder for anything else is refused, on the same line too; breaks: an ordinary grep with --exclude-dir=.git is refused and its line's results are lost", () => {
  const refused = (payloads: ReadonlyArray<string>) =>
    payloads.filter((command) => decision(writer, "Bash", { command }).kind === "deny");
  expect(
    refused([
      "grep -rn x . --exclude-dir=node_modules --exclude-dir=.git | head",
      "grep -rn x --exclude-dir='.git' --exclude-dir .git .",
      "tar cf /tmp/a.tar --exclude=./.git .",
      "find . -type f -not -path './.git/*' | head",
      "find . ! -path '*/.git/*' -name '*.ts'",
      "find . -name .git -prune -o -type f -print",
    ]),
  ).toEqual([]);
  const reaches = [
    "grep -rn x . --exclude-dir=.git; cat .git/config",
    "cat --exclude-dir=.git/config",
    "GIT_DIR=.git ls",
    "cp a --target-directory=.git",
    "find . -name .git -exec rm -rf {} +",
    "find . -name .git -prune -exec rm -rf {} +",
    "find . -path './.git/*' -delete",
    "rm -rf ./.git",
  ];
  expect(refused(reaches)).toEqual(reaches);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | if (GIT_READ_ONLY.has(subcommand)) return true; → if (GIT_READ_ONLY.has(subcommand) || subcommand === "fetch") return true;
it("CM47: Git in a writer's copy only reads: its listings of branches, refs, remotes, stashes and ignored files and an archive to its output run, while a commit, add, rm, mv, reset, checkout, merge, push, a stash, a branch or remote change, worktree, rebase, pull or fetch, Git -C out of the copy and -c are refused", () => {
  expect(
    decision(writer, "Bash", {
      command: 'ssh appdev "git status && git log -5 --oneline && git diff HEAD~1..HEAD"',
    }),
  ).toEqual({
    kind: "allow",
    updatedInput: {
      command:
        "zcp run appdev sh -c 'cd /var/www/.crew/main-backend && CREW_PORT=3001 DATABASE_URL=postgres://db/backend timeout 600 sh -c '\\''git status && git log -5 --oneline && git diff HEAD~1..HEAD'\\'''",
    },
  });
  const git = (args: string) =>
    decision(writer, "Bash", { command: `zcp run appdev sh -c ${shellQuote(`git ${args}`)}` }).kind;
  for (const reads of [
    "--no-pager show HEAD",
    "branch -a",
    "branch",
    "branch --contains HEAD~2",
    "branch -vv --list crew/*",
    "show-ref --heads",
    "remote -v",
    "remote get-url origin",
    "stash list",
    "check-ignore -v dist/app.js",
    "-C apps/web log -3",
    "archive HEAD src",
  ]) {
    expect([reads, git(reads)]).toEqual([reads, "allow"]);
  }
  for (const writes of [
    "commit -am x",
    "add -A",
    "rm -r old",
    "mv a.ts b.ts",
    "reset --hard",
    "checkout main",
    "merge crew/frontend",
    "push",
    "stash",
    "branch x",
    "branch -D crew/frontend",
    "remote add fork https://example.com/x.git",
    "worktree add ../x",
    "rebase main",
    "pull",
    "fetch",
    "-C /var/www log",
    "-C ../frontend status",
    "-c core.hooksPath=x status",
    "archive -o dist.tar HEAD",
  ]) {
    expect([writes, git(writes)]).toEqual([writes, "deny"]);
  }
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | const git = run[1] === "git" ? "git " : ""; → const git = "";
it("CM-ZCPGIT: A builder's zcp git to its own service is judged by its git command and runs as plain git in its copy with the rest of its line, while one that writes, leaves the copy or names another service is refused; breaks: reading history is refused as writing, and the tests on the same line never start", () => {
  const run = (command: string) => decision(writer, "Bash", { command });
  expect([
    run("zcp git appdev log -3 && npm test"),
    run("cd /tmp; zcp git appdev -C /var/www/.crew/main-backend show HEAD | head"),
    run("zcp run appdev sh -c 'zcp git appdev status'"),
  ]).toEqual([
    run("git log -3 && npm test"),
    run("cd /tmp; git -C /var/www/.crew/main-backend show HEAD | head"),
    run("git status"),
  ]);
  expect(run("git log -3 && npm test").kind).toBe("allow");
  expect(
    [
      "zcp git appdev commit -am x",
      "zcp git appdev push",
      "zcp git appdev -C /var/www log",
      "zcp git appdev",
      "zcp git apidev log",
      'sh -c "zcp git appdev push"',
    ].map((command) => run(command).kind),
  ).toEqual(["deny", "deny", "deny", "deny", "deny", "deny"]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | programs.some((program) => PROCESS_FINDERS.has(program)) → programs.every((program) => PROCESS_FINDERS.has(program))
it("CM71: A writer's command never kills by pattern: pkill, killall and a kill fed by pgrep or pidof, through $( ), backticks or xargs, are refused, as the pattern also matches the shell they run in and other people's processes, while a kill by PID and a wait on one run", () => {
  const run = (payload: string) =>
    decision(writer, "Bash", { command: `zcp run appdev sh -c ${shellQuote(payload)}` }).kind;
  expect([
    run("pkill -f 'nx serve'"),
    run("sleep 1; sudo killall node"),
    run("kill $(pgrep -f 'nx serve')"),
    run("kill -9 `pgrep node`"),
    run("pgrep -f vite | xargs -r kill"),
    run("kill $(pidof node)"),
    run("nohup npx nx serve web > /tmp/web.log 2>&1 < /dev/null & echo $!"),
    run("kill 4242; timeout 300 sh -c 'while kill -0 4242 2>/dev/null; do sleep 5; done'"),
    run("pgrep -fa 'nx serve'"),
  ]).toEqual(["deny", "deny", "deny", "deny", "deny", "deny", "allow", "allow", "allow"]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | SAVED_OUTPUT.exec(path)?.[1] === sessionId → SAVED_OUTPUT.test(path)
it("CM74: A crewmate reads Claude Code's saved output of a call only in its own session: another session's saved output, or any when the call names no session, is refused; breaks: a crewmate reads what another crewmate's or the person's commands printed", () => {
  const saved = (session: string) =>
    `/home/zerops/.claude/projects/-var-www/${session}/tool-results/b80he10z.txt`;
  const read = (ctx: LiveGateContext, path: string, sessionId?: string) =>
    decideCrewTool(ctx, {
      toolName: "Read",
      input: { file_path: path },
      ...(sessionId === undefined ? {} : { sessionId }),
    }).kind;
  expect([
    read(writer, saved("5f1c"), "5f1c"),
    read(reader, saved("5f1c"), "5f1c"),
    read(writer, saved("9e07"), "5f1c"),
    read(writer, saved("5f1c")),
  ]).toEqual(["allow", "allow", "deny", "deny"]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | path.startsWith(browserPictures(sessionId)) && → path.startsWith("/tmp/crew-browser-") &&
it("CM-OWNPICTURES: A reader's screenshot command that names no file gets one of its own session's, which that session reads, while another session's picture, the browser's shared folder, any other file in /tmp, a link out and a search are refused; breaks: a reviewer never sees the picture it just took, or opens the ones of the person's Mate", () => {
  const reviewer: LiveGateContext = {
    ...reader,
    member: { ...reader.member, looksAt: ["http://pool-1.internal:3001"] },
    realpath: (path) => (path.endsWith("-link.png") ? "/etc/secret.png" : realpath(path)),
  };
  const call = (toolName: string, input: Record<string, unknown>, sessionId = "5f1c") =>
    decideCrewTool(reviewer, { toolName, input, sessionId, toolUseId: "toolu_1" });
  const url = "http://pool-1.internal:3001/";
  const taken = call("mcp__zerops__zerops_browser", {
    url,
    commands: [["click", "#go"], ["screenshot"], ["screenshot", "/tmp/mine.png"]],
  });
  const picture = "/tmp/crew-browser-5f1c-toolu_1-1.png";
  expect(taken).toEqual({
    kind: "allow",
    updatedInput: {
      url,
      commands: [
        ["click", "#go"],
        ["screenshot", picture],
        ["screenshot", "/tmp/mine.png"],
      ],
    },
  });
  expect(call("Read", { file_path: picture }).kind).toBe("allow");
  expect(
    [
      call("Read", { file_path: picture }, "9e07"),
      call("Read", { file_path: "/tmp/crew-browser-5f1c-link.png" }),
      call("Read", { file_path: "/tmp/crew-browser-5f1c-x/../../etc/a.png" }),
      call("Read", { file_path: "/tmp/mine.png" }),
      call("Read", {
        file_path: "/home/zerops/.agent-browser/tmp/screenshots/screenshot-1798159392161.png",
      }),
      call("Grep", { path: "/tmp", pattern: "x" }),
    ].map(({ kind }) => kind),
  ).toEqual(["deny", "deny", "deny", "deny", "deny", "deny"]);
});

const devServer = { name: "web", port: 3000, command: "npm run dev -- --host 0.0.0.0", cwd: "." };
// witness: apps/server/src/zerops/crew/CrewPolicy.ts | return isWithin(path, lane.mountDir) && isWithin(ctx.realpath(path), ctx.realpath(lane.mountDir)) → return isWithin(path, lane.mountDir)
it("CM-COMPUTERRUN: A builder sends a folder of its copy to the person's computer, runs in it and brings files back into its copy, each command by itself and as plain words; a folder outside its copy or behind a link, a second command after it, an app on the person's screen and the connection itself are refused, and a reader runs none; breaks: a builder reaches the Mate's own machine or the person's screen, or a 3D page is measured where no graphics card is", () => {
  const ran = (ctx: LiveGateContext, command: string) => {
    const decided = decision(ctx, "Bash", { command });
    return decided.kind === "deny" ? "refused" : (decided.updatedInput?.command ?? command);
  };
  const copy = "/var/www/appdev/.crew/main-backend";
  expect([
    ran(writer, "computer status"),
    ran(writer, "cd qa && computer copy"),
    ran(writer, `cd ${copy}/qa && computer run --as 'Measuring the menu' 'node a.mjs | tail -3'`),
    ran(writer, 'cd qa && computer run "echo $HOME"'),
    ran(writer, "cd /var/www/.crew/main-backend/qa && computer get out tmp/out"),
    ran(writer, "cd qa && computer get out /var/www/appdev/src"),
    ran(writer, "cd /var/www && computer copy"),
    ran(writer, "cd escape && computer copy"),
    ran(writer, "computer run ls; cat /etc/passwd"),
    ran(writer, "computer run ls && rm -rf /var/www"),
    ran(writer, "computer device snapshot"),
    ran(writer, "computer forget"),
    ran(reader, "computer status"),
  ]).toEqual([
    `cd ${copy} && computer status`,
    `cd ${copy}/qa && computer copy`,
    `cd ${copy}/qa && computer run --as 'Measuring the menu' 'node a.mjs | tail -3'`,
    `cd ${copy}/qa && computer run 'echo $HOME'`,
    `cd ${copy}/qa && computer get out tmp/out`,
    ...Array<string>(8).fill("refused"),
  ]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | const closed = refusal(ctx, paths.lexical) ?? refusal(ctx, paths.real); → const closed = refusal(ctx, paths.lexical);
it("CM-SHOWS: A crewmate shows with its report only a file it may read, a builder's named as its commands see it, and a picture its own browser kept, by its file or its shot's name, or one it was given, by its name, never one a link leads to outside or another chat's shot; breaks: a crewmate hands on the crew home or a private chat's picture as a picture of its work", () => {
  const shown = (ctx: LiveGateContext, name: string) => {
    const file = crewmateShows(ctx, name, {
      shots: new Set(["shot-3"]),
      given: new Map([["page.png", "/kept/p1.png"]]),
    });
    return "path" in file ? file.path : "refused";
  };
  expect([
    shown(writer, "tmp/menu.png"),
    shown(writer, "/var/www/.crew/main-backend/tmp/menu.png"),
    shown(reader, "/var/www/appdev/.crew/main-backend/tmp/menu.png"),
    shown(reader, "/tmp/crew-browser-5f1c-toolu_1-0.png"),
    shown(reader, "/home/zerops/.claude/projects/-var-www/5f1c/tool-results/mcp-zerops-blob-1.png"),
    shown(reader, "shot-3"),
    shown(lead, "page.png"),
    shown(reader, "shot-4"),
    shown(lead, "other.png"),
    shown(reader, "/var/www/appdev/.crew/main-backend/crewfiles/map.png"),
    shown(reader, "/var/www/.zcp/state/pictures/shot-3.png"),
    shown(reader, "/tmp/other.png"),
  ]).toEqual([
    "/var/www/appdev/.crew/main-backend/tmp/menu.png",
    "/var/www/appdev/.crew/main-backend/tmp/menu.png",
    "/var/www/appdev/.crew/main-backend/tmp/menu.png",
    "/tmp/crew-browser-5f1c-toolu_1-0.png",
    "/home/zerops/.claude/projects/-var-www/5f1c/tool-results/mcp-zerops-blob-1.png",
    "/var/www/.zcp/state/pictures/shot-3.png",
    "/kept/p1.png",
    "refused",
    "refused",
    "refused",
    "refused",
    "refused",
  ]);
});

const shaped = (turn: LiveGateContext["turn"]): LiveGateContext => ({
  ...writer,
  turn,
  devServer,
});
const holder: LiveGateContext = { ...shaped("claim-start"), holdsClaim: true };

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | if (claimCommand !== undefined && payload.trim() === claimTurnPayload(ctx)) { → if (false) {
it("CM-CLAIMFORM: A claim turn's card command passes the gate as the card writes it, and wrapped as the commands rule asks or as a plain command it runs as the card's own; the commands rule names it as this turn's exception; breaks: a builder refuses the card's command as outside its permitted form and nothing is shown on dev", () => {
  const seat = { crew: "main", handle: "backend" };
  const card = showOnDevCommand("appdev", seat, devServer);
  const script = showOnDevScript(seat, devServer);
  const ran = (command: string) => {
    const decided = decision(holder, "Bash", { command });
    return decided.kind === "allow" ? (decided.updatedInput?.command ?? command) : decided.kind;
  };
  expect([
    ran(card),
    ran(`ssh appdev "${script.replaceAll('"', '\\"')}"`),
    ran(`zcp run appdev sh -c ${shellQuote(script)}`),
    ran(script),
    crewExactCommandRule(holder)?.includes(card),
  ]).toEqual([card, card, card, card, true]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | if (/(?:^|[\s;&|(])zcp-devsup(?:$|[\s;&|)])/u.test(payload)) { → if (false) {
it("CM48: Only a turn the crew shaped for a Show-on-dev claim moves the dev server, by its one command from the claimed copy, and the release turn gives the tree back; a dev server call or supervisor command in an ordinary turn is refused, as is one on another host, port or command", () => {
  const restart = {
    action: "restart",
    hostname: "appdev",
    port: 3000,
    processMatch: "npm run dev -- --host 0.0.0.0",
  };
  const fromCopy = { ...restart, workDir: "/var/www/.crew/main-backend" };
  const tool = "mcp__zerops__zerops_dev_server";
  const run = (command: string) => ({ command });
  const show = (cwd: string) =>
    `zcp run appdev sh -c ${shellQuote(
      `zcp-devsup ctl --json stop web && zcp-devsup ctl --json run --name show-main-backend --cwd ${cwd} --port 3000 -- ${shellQuote(devServer.command)}`,
    )}`;
  const giveBack = `zcp run appdev sh -c ${shellQuote("zcp-devsup ctl --json rm show-main-backend; zcp-devsup ctl --json start web")}`;
  expect(decision(shaped("claim-release"), "Bash", run(giveBack)).kind).toBe("allow");
  expect(decision(holder, "Bash", run(show(".crew/main-backend"))).kind).toBe("allow");
  expect(decision(holder, tool, fromCopy).kind).toBe("deny");
  expect(decision(writer, tool, restart).kind).toBe("deny");
  expect(decision(writer, "Bash", run(giveBack)).kind).toBe("deny");
  expect(decision(writer, tool, { action: "status", hostname: "appdev" }).kind).toBe("deny");
  expect(decision(holder, "Bash", run(show("."))).kind).toBe("deny");
  expect(decision(holder, "Bash", run(show(".crew/frontend"))).kind).toBe("deny");
  expect(decision(shaped("claim-release"), tool, { ...restart, port: undefined }).kind).toBe(
    "deny",
  );
  expect(decision(shaped("claim-release"), tool, { ...restart, port: 8080 }).kind).toBe("deny");
  expect(
    decision(shaped("claim-release"), tool, { ...restart, processMatch: undefined }).kind,
  ).toBe("deny");
  expect(decision(shaped("claim-release"), tool, { ...restart, processMatch: "npm" }).kind).toBe(
    "deny",
  );
  expect(
    decision(shaped("claim-release"), tool, { ...restart, command: "node server.js" }).kind,
  ).toBe("deny");
  expect(decision(shaped("claim-release"), tool, { ...restart, hostname: "apidev" }).kind).toBe(
    "deny",
  );
  expect(decision(shaped("claim-release"), tool, { ...restart, action: "stop" }).kind).toBe("deny");
  expect(decision(shaped("claim-release"), tool, { ...restart, logFile: "/tmp/x.log" }).kind).toBe(
    "deny",
  );
  expect(decision({ ...writer, turn: "claim-release" }, tool, restart).kind).toBe("deny");
  expect(
    decision({ ...reader, turn: "claim-start", devServer, holdsClaim: true }, tool, fromCopy).kind,
  ).toBe("deny");
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | return new URL(url).hostname === container; → return new URL(url).hostname.endsWith(".zerops");
it("CM49: A writer verifies its own host and opens the browser while dev shows its work, or at any time on a pool container of its own, the browser there only at that container's address; on a dev service shared with the person it needs the claim", () => {
  const verify = (ctx: LiveGateContext, host: string) =>
    decision(ctx, "mcp__zerops__zerops_verify", { serviceHostname: host }).kind;
  const browse = (ctx: LiveGateContext, url: string) =>
    decision(ctx, "mcp__zerops__zerops_browser", { url }).kind;
  const poolLane = crewLane(
    { host: "webpool-3", mountPath: "/var/www/webpool-3", remotePath: "/var/www" },
    { crew: "main", handle: "backend" },
  );
  const onPool: LiveGateContext = {
    ...writer,
    member: { ...writer.member, lane: poolLane, container: "node-id-7.runtime.webpool.zerops" },
  };
  const unknownPool: LiveGateContext = {
    ...onPool,
    member: { ...onPool.member, container: null },
  };
  expect([
    verify(holder, "appdev"),
    verify(writer, "appdev"),
    verify(holder, "apidev"),
    browse(holder, "https://appdev"),
    browse(writer, "https://appdev"),
  ]).toEqual(["allow", "deny", "deny", "allow", "deny"]);
  expect([
    verify(onPool, "webpool-3"),
    verify(onPool, "webpool-4"),
    browse(onPool, "http://node-id-7.runtime.webpool.zerops:3001/#/s/buttons"),
    browse(onPool, "http://node-id-7.runtime.webpool.zerops:6106/"),
    browse(onPool, "http://node-id-8.runtime.webpool.zerops:3001/"),
    browse(onPool, "https://mate.zerops.io/"),
    verify(unknownPool, "webpool-3"),
    browse(unknownPool, "http://node-id-7.runtime.webpool.zerops:3001/"),
  ]).toEqual(["allow", "deny", "allow", "allow", "deny", "deny", "allow", "deny"]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | origin === new URL(app).origin); → new URL(origin).hostname === new URL(app).hostname);
it("CM62: A reader's browser opens only the own app of the writer whose task it reviews: any other port or host is refused, as is the browser for a reader that reviews nothing", () => {
  const reviewing: LiveGateContext = {
    ...reader,
    member: { ...reader.member, looksAt: ["http://appdev:3001"] },
  };
  const browse = (ctx: LiveGateContext, url: string) =>
    decision(ctx, "mcp__zerops__zerops_browser", { url }).kind;
  expect([
    browse(reviewing, "http://appdev:3001/guestbook?page=2"),
    browse(reviewing, "http://appdev:3000/"),
    browse(reviewing, "http://apidev:3001/"),
    browse(reviewing, "https://mate.zerops.io/"),
    browse(reader, "http://appdev:3001/"),
  ]).toEqual(["allow", "deny", "deny", "deny", "deny"]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | (copy) => copy.container === hostname && String(copy.crewPort) !== port, → (copy) => copy.container === hostname && String(copy.crewPort) === port,
it("CM-READERLANDED: A reader's and the lead's browser opens what landed, on any port of the crew's pool containers but the one a builder's own copy runs on, whether or not its piece reviews one builder's work; a container outside the crew is refused; breaks: nobody in a crew can look at the product as it stands, only at one builder's unfinished copy", () => {
  const landedOn = [
    { container: "node-id-7.runtime.webpool.zerops", crewPort: 3001 },
    { container: "node-id-8.runtime.webpool.zerops", crewPort: null },
  ];
  const browse = (from: LiveGateContext, url: string) =>
    decision({ ...from, member: { ...from.member, landedOn } }, "mcp__zerops__zerops_browser", {
      url,
    }).kind;
  expect([
    browse(reader, "http://node-id-7.runtime.webpool.zerops:5173/?page=2"),
    browse(lead, "http://node-id-8.runtime.webpool.zerops:5173/"),
    browse(reader, "http://node-id-7.runtime.webpool.zerops:3001/"),
    browse(reader, "http://node-id-9.runtime.webpool.zerops:5173/"),
    browse(reader, "https://mate.zerops.io/"),
  ]).toEqual(["allow", "allow", "deny", "deny", "deny"]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | if (draftOn.includes(hostname)) return true; → if (draftOn.includes(hostname)) return false;
it("CM-LOOKSATDRAFT: A reader's and the lead's browser opens the run's Draft on the Mate's own copy of it, and any public address of the project, but the Mate's own app, a crew port and another project's; a writer's stays its own app; breaks: a lead plans a design pass over a page it is refused, and reads its code instead", () => {
  const draft = {
    draftOn: ["node-id-1.runtime.webpool.zerops"],
    mateOrigin: "https://zcp-2fa4-8080.prg1.zerops.app",
    crewPorts: [3001],
  };
  const browse = (from: LiveGateContext, url: string) =>
    decision({ ...from, member: { ...from.member, ...draft } }, "mcp__zerops__zerops_browser", {
      url,
    }).kind;
  expect([
    browse(lead, "http://node-id-1.runtime.webpool.zerops:4321/"),
    browse(reader, "https://webpool-2fa4-4001.prg1.zerops.app/pitch"),
    browse(lead, "https://appdev-2fa4.prg1.zerops.app/"),
  ]).toEqual(["allow", "allow", "allow"]);
  expect([
    browse(lead, "https://zcp-2fa4-8080.prg1.zerops.app/"),
    browse(reader, "https://appdev-2fa4-3001.prg1.zerops.app/"),
    browse(reader, "https://webpool-9c1b-4001.prg1.zerops.app/"),
    browse(reader, "http://node-id-9.runtime.webpool.zerops:4321/"),
    browse(writer, "https://zcp-2fa4-8080.prg1.zerops.app/"),
  ]).toEqual(["deny", "deny", "deny", "deny", "deny"]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | return args.action === "status" → return args.action === "status" || args.action === "describe-change"
it("CM-LEADNODESCRIBE: No crewmate, the lead included, describes the run's Draft, with handover or as a working note: the Mate alone writes its note and hands it over once the run has finished; breaks: each landing rewrites the Draft's note as the run goes, or a partly built Draft is handed over and HQ builds a Preview of it", () => {
  const describe = (ctx: LiveGateContext, args: Record<string, unknown>) =>
    decision(ctx, "mcp__zerops__zerops_workflow", { action: "describe-change", ...args }).kind;
  expect([
    describe(lead, { service: "apppool-9", description: "The Draft now…" }),
    describe(lead, { service: "apppool-9", description: "…", handover: true }),
    describe(writer, { service: "apppool-9", description: "…" }),
  ]).toEqual(["deny", "deny", "deny"]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | protocol === "https:" && → protocol !== "" &&
it("CM-WEB: A crewmate of any kind searches the web and reads a public page, on Claude as on Codex, and no address that answers only inside the project or on the Mate's machine; breaks: the same crewmate can look something up on one agent and not on another, or a page's words send it to a service nobody lent it", () => {
  const reads = (url: string) =>
    [writer, reader, lead].map((ctx) => decision(ctx, "WebFetch", { url }).kind);
  const everyone = ["allow", "allow", "allow"];
  const nobody = ["deny", "deny", "deny"];
  expect({
    search: [writer, reader, lead].map((ctx) => decision(ctx, "WebSearch", { query: "x" }).kind),
    listed: ["WebSearch", "WebFetch"].filter((tool) => crewUnlistedTools("reader").includes(tool)),
    page: reads("https://docs.example.com/guide?a=1"),
    plain: reads("http://docs.example.com/guide"),
    service: reads("https://appdev:3001/"),
    container: reads("https://node-id-7.runtime.webpool.zerops/"),
    machine: reads("https://127.0.0.1/"),
    nothing: reads("docs"),
  }).toEqual({
    search: everyone,
    listed: [],
    page: everyone,
    plain: nobody,
    service: nobody,
    container: nobody,
    machine: nobody,
    nothing: nobody,
  });
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | "deploy", → "verify",
it("CM-UNLISTED: The tools a crew request leaves out are ones the gate refuses every crewmate whatever the call, under the claim, on a pool container of its own or reviewing an app, and the tools a crewmate works with stay listed, while a reader and the lead are not sent the writers' tools either; breaks: a crewmate is never shown a tool its work needs, such as verify, the browser or a reader's search", () => {
  const onPool: LiveGateContext = {
    ...writer,
    member: { ...writer.member, container: "node-id-7.runtime.webpool.zerops" },
  };
  const reviewing: LiveGateContext = {
    ...reader,
    member: { ...reader.member, looksAt: ["http://appdev:3001"] },
  };
  const holding: LiveGateContext = { ...writer, holdsClaim: true, turn: "claim-start" };
  const anyCall = {
    serviceHostname: "appdev",
    url: "http://appdev:3001/",
    action: "status",
    file_path: "/var/www/appdev/.crew/main-backend/a.ts",
  };
  const allowedSomewhere = [writer, holding, onPool, reader, reviewing, lead].flatMap((ctx) =>
    crewUnlistedTools(ctx.member.kind).filter(
      (toolName) => decision(ctx, toolName, anyCall).kind === "allow",
    ),
  );
  expect(allowedSomewhere).toEqual([]);
  const worksWith = [
    "Read",
    "Glob",
    "Grep",
    "Write",
    "Edit",
    "Bash",
    "ToolSearch",
    "TodoWrite",
    "TaskCreate",
    "mcp__crew__crew_report",
    "mcp__zerops__zerops_discover",
    "mcp__zerops__zerops_knowledge",
    "mcp__zerops__zerops_logs",
    "mcp__zerops__zerops_verify",
    "mcp__zerops__zerops_browser",
    "mcp__zerops__zerops_workflow",
    "mcp__zerops__zerops_dev_server",
  ];
  const leftOut = (kind: "writer" | "reader" | "lead") =>
    worksWith.filter((toolName) => crewUnlistedTools(kind).includes(toolName));
  // Claude Code offers Grep and Glob only to a session without Bash.
  expect([leftOut("writer"), leftOut("reader"), leftOut("lead")]).toEqual([
    [],
    ["Write", "Edit", "Bash"],
    ["Write", "Edit", "Bash"],
  ]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | name === "NODE_OPTIONS" ? → name === "NODE_OPTION" ?
it("CM-BUILDERHEAP: A builder's own command keeps the heap zcp run gives Node beside the crewmate's own NODE_OPTIONS, as its check does, unless they set the heap; breaks: a build passes in the check and dies in the shell of a builder with any Node option", () => {
  const prefixed = (options: string) => {
    const member = { ...writer.member, env: { NODE_OPTIONS: options } };
    const decided = decision({ ...writer, member }, "Bash", { command: "npm test" });
    return decided.kind === "allow" ? String(decided.updatedInput?.command) : decided.kind;
  };
  expect([
    prefixed("--enable-source-maps").includes(
      'NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }"--enable-source-maps timeout',
    ),
    prefixed("--max-old-space-size=300").includes("NODE_OPTIONS=--max-old-space-size=300 timeout"),
  ]).toEqual([true, true]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | `${closed.hidden} is closed to you. ${MATE_CAN}` → `${closed.hidden} is closed to you.`
it("CM-MATECAN: What is closed to a crewmate (a hidden folder, a path outside the code and the Mate's home, a tool it lacks, a workflow, a deploy) names its Mate as the way, and a builder's own /tmp the command that reaches it; breaks: a crewmate stands still, or asks the person for a picture its Mate can open", () => {
  const says = (ctx: LiveGateContext, toolName: string, input: Record<string, unknown> = {}) => {
    const answer = decision(ctx, toolName, input);
    return answer.kind === "deny" ? answer.reason : "";
  };
  const closed = [writer, reader, lead].flatMap((ctx) => [
    says(ctx, "Read", { file_path: "/var/www/.hidden/shot.png" }),
    says(ctx, "Read", { file_path: "/home/zerops/.shots/shot.png" }),
    says(ctx, "Read", { file_path: "/opt/shot.png" }),
    says(ctx, "mcp__designs__get_screen"),
    says(ctx, "mcp__zerops__zerops_workflow", { action: "start" }),
    says(ctx, "mcp__zerops__zerops_deploy"),
  ]);
  expect(closed.filter((text) => !text.endsWith(MATE_CAN))).toEqual([]);
  const own = says(writer, "Read", { file_path: "/tmp/shot.png" });
  const browser = says(reader, "mcp__zerops__zerops_browser", { commands: [] });
  expect([
    own.includes("wrote is on your service"),
    own.includes(`For any other file: ${MATE_CAN}`),
    browser.includes("name what you could not see"),
    browser.includes(MATE_CAN),
  ]).toEqual([true, true, true, false]);
});

// witness: apps/server/src/zerops/crew/CrewPolicy.ts | "Monitor", → "Watch",
it("CM-NOMONITOR: No crewmate is sent Monitor, which the gate refuses a builder too; breaks: a builder starts a watch, is refused and starts it again", () => {
  expect([
    decision(writer, "Monitor", { command: "tail -f app.log" }).kind,
    ...(["writer", "reader", "lead"] as const).map((kind) =>
      crewUnlistedTools(kind).includes("Monitor"),
    ),
  ]).toEqual(["deny", true, true, true]);
});
