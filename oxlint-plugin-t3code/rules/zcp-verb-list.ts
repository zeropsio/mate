// The Mate server spawns `zcp` with no argv outside a closed list; the contract
// is `zeropsio/zcp:docs/mate-contract.md` (The commands the server runs). Each verb has one
// spawner:
// - `mate status`, `mate update` (ZeropsCli.ts, spec §2.9 MU-2);
// - `mate configure` (ZeropsCli.ts: zcp's steps that need the Mate's key, run once at the first
//   key the server holds, ZeropsMateConfigure.ts);
// - `version` (ZeropsCli.ts: which zcp the container runs);
// - `where` (ZeropsCli.ts: where the work stands, before a run's message);
// - `node-heap <host>` (ZeropsCli.ts: Node's heap for a crewmate's setup and check, spec §6.9);
// - `inventory` (ZeropsCli.ts: the copies and branches reported to HQ, spec §2.8d);
// - `lease acquire` (ZeropsCli.ts: a crew writer takes its own copy);
// - `lease task` (ZeropsCli.ts: tells zcp the task of a particular lease holding);
// - `lease release` (ZeropsCli.ts: a removed writer or archived conversation
//   gives its workspace back; zcp refuses while work is unsaved);
// - `lease holds` (ZeropsCli.ts: the files only a crew copy's folder holds, before it is deleted);
// - `origin answered` (ZeropsCli.ts: the person kept an address outside GitHub in Mate, which
//   HQ records nowhere, so zcp ends its ask of it; The origin tell);
// - `ask held` (ZeropsCli.ts: whether a value a card asks a person for is there by now) and
//   `ask declined` (ZeropsCli.ts: the person declined it, so no Draft waits on it);
// - `studio console serve` (ZeropsDataConsole.ts, the Data Console engine host);
// - `git <host> ls-remote` (ZeropsGitRemoteProbe.ts: a checkout's remote health);
// - `git <alias> fetch origin refs/heads/<branch>`, `git <alias> fetch origin --stdin` and
//   `git <alias> push origin <commit>:refs/heads/<branch>` (ZeropsCli.ts: a crew builder's copy
//   takes in the Draft its run works in and the file contents its move there lacks, and hands its
//   head back, never forced);
// - `git <host> fetch --no-tags origin +refs/heads/*:refs/remotes/origin/*` (ZeropsCli.ts: before a
//   crew run on main, every branch of the origin into the dev service's remote-tracking refs, and
//   none of its tags).
// The agent sign-in flag is written through the API (ZeropsAgentFlag.ts), not
// by spawning `zcp agent mark-oauth`.
// Everything else the product needs from the platform is read by the client
// with the user's own token (rule 1), and zcp never grows a layer for mate
// (rule 3).
// A zcp argv is an array whose first element spreads `baseArgs` or
// `<object>.baseArgs`. It is read element by element after that spread: a string
// literal gives its value, a template its words with `*` for each value, any other
// expression (the host, a branch) gives `*`, and a spread or an empty slot ends the
// reading; in an exact argv it is refused.
import { defineRule } from "@oxlint/plugins";

const ALLOWED_ARGV = [
  "mate status",
  "mate update",
  "mate configure",
  "studio console serve",
  "lease acquire",
  "lease task",
  "lease release",
  "lease holds",
  "origin answered",
  "ask held",
  "ask declined",
  "version",
  "where",
  "inventory",
  "node-heap",
  "git * ls-remote",
];

// Read whole: nothing may follow, so no flag (`--force`) joins a Git write.
const EXACT_ARGV = [
  "git * fetch origin refs/heads/*",
  "git * fetch origin --stdin",
  "git * fetch --no-tags origin +refs/heads/*:refs/remotes/origin/*",
  "git * push origin *:refs/heads/*",
];

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Restrict zcp commands spawned by the server to the verbs in MA-6." },
  },
  create(context) {
    const file = context.filename
      .replaceAll("\\", "/")
      .match(/(?:^|\/)(apps\/server\/src\/zerops\/.*\.tsx?)$/u)?.[1];
    if (!file || /\.test\.tsx?$/u.test(file)) return {};

    return {
      ArrayExpression(node) {
        const [spread, ...args] = node.elements;
        if (spread?.type !== "SpreadElement") return;
        const base = spread.argument;
        const spreadsBaseArgs =
          (base.type === "Identifier" && base.name === "baseArgs") ||
          (base.type === "MemberExpression" &&
            !base.computed &&
            base.property.type === "Identifier" &&
            base.property.name === "baseArgs");
        if (!spreadsBaseArgs) return;
        const words: string[] = [];
        for (const arg of args) {
          if (!arg || arg.type === "SpreadElement") {
            if (words.length) words.push("...");
            break;
          }
          words.push(
            arg.type === "Literal" && typeof arg.value === "string"
              ? arg.value
              : arg.type === "TemplateLiteral"
                ? arg.quasis.map((quasi) => quasi.value.raw).join("*")
                : "*",
          );
        }
        if (!words.length) return;
        const argv = words.join(" ");
        if (
          !EXACT_ARGV.includes(argv) &&
          !ALLOWED_ARGV.some((verb) => argv === verb || argv.startsWith(`${verb} `))
        ) {
          context.report({
            node,
            message: `${file}: zcp argv "${argv}" is outside the MA-6 verb list.`,
          });
        }
      },
    };
  },
});
