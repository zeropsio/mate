/**
 * What a crew script may remove or overwrite: a file only while Git holds what is in it, a commit
 * having the same bytes at its path. Every script that moves a tree, resets a copy, sets files aside
 * or takes a directory away asks here; one that cannot keep a file leaves it and says so.
 *
 * @module crewKeeps
 */
import { shellQuote } from "../ZeropsWorkspaceAccess.ts";
import { laneDirectory, laneName, type CrewSeat } from "./crewLanes.ts";
import { git, laneStands, shellVariable, type GitAt, type ShellVariable } from "./CrewShell.ts";

/**
 * `held <revision> <path>`: the file is the revision's, its bytes, type and executable bit; with
 * `cut`, also only the beginning of its bytes, which is what a killed Git leaves of a file it was
 * writing.
 */
const HELD =
  "held() {\n" +
  '  mode=$(git --literal-pathspecs ls-tree "$1" -- "$2") || return 1\n' +
  '  case "$mode" in\n' +
  '    120000*) [ -L "$2" ] && [ "$(readlink "$2")" = "$(git cat-file blob "$1:$2")" ]; return ;;\n' +
  '    100755*) [ -x "$2" ] || return 1 ;;\n' +
  '    100644*) [ ! -x "$2" ] || return 1 ;;\n' +
  "    *) return 1 ;;\n" +
  "  esac\n" +
  '  [ -f "$2" ] && [ ! -L "$2" ] || return 1\n' +
  '  if [ "$3" = cut ]; then git cat-file --filters "$1:$2" | head -c "$(($(wc -c < "$2")))" 2>/dev/null | cmp -s - "$2"\n' +
  '  else git cat-file --filters "$1:$2" | cmp -s - "$2"; fi\n' +
  "}\n" +
  'stands() { [ -e "$1" ] || [ -L "$1" ]; }\n';

/** The first arguments by `names`, then `body` for each path (`$p`) of the NUL-separated list on stdin. */
const eachPath = (
  names: ReadonlyArray<string>,
  body: string,
  values: ReadonlyArray<string>,
): string =>
  `xargs -0 sh -c ${shellQuote(`${HELD}${names.map((name) => `${name}=$1; shift\n`).join("")}for p do\n${body}done\n`)} crew ${values.join(" ")}`;

const root = (at: GitAt): string => shellQuote(at === "integration" ? "." : laneDirectory(at.lane));

const word = (value: string | ShellVariable): string =>
  typeof value === "string" ? shellQuote(value) : `"$${value.variable}"`;

/** Prints what stands where a move or a merge would write a path of `to` that HEAD lacks. */
const IN_THE_WAY =
  "  at=$p; above=$p\n" +
  "  while :; do\n" +
  '    case "$above" in */*) above=${above%/*} ;; *) break ;; esac\n' +
  '    if [ -L "$above" ] || { [ -e "$above" ] && [ ! -d "$above" ]; }; then at=$above; fi\n' +
  "  done\n" +
  '  if [ "$at" != "$p" ]; then ! git ls-files --error-unmatch -- ":(literal)$at" >/dev/null 2>&1 || continue\n' +
  '  elif [ -d "$p" ] && [ ! -L "$p" ]; then [ -n "$(git ls-files --others -- ":(literal)$p" | head -n 1)" ] || continue\n' +
  '  elif stands "$p"; then ! held "$to" "$p" || continue\n' +
  "  else continue; fi\n" +
  // A merge writes only what the other side changed: a file this side stopped tracking stays.
  '  [ -z "$base" ] || ! git diff --quiet "$base" "$to" -- ":(literal)$p" || continue\n' +
  "  printf '\\t%s\\n' \"$at\"\n";

/**
 * A command that ends as Git's own refusal, before anything is written, while `to` brings a file
 * where one stands that Git does not hold. Git asks this itself only of files it does not ignore.
 */
export const wayClear = (
  at: GitAt,
  to: string | ShellVariable,
  how: "move" | "merge" = "move",
): string =>
  `( cd ${root(at)} && base= && names=$(mktemp) || exit 1\n` +
  "  trap 'rm -f \"$names\"' EXIT\n" +
  (how === "merge"
    ? // Git before 2.38 writes no merge's tree; the other side names every file the merge can bring.
      `  if git merge-tree --write-tree HEAD ${word(to)} > "$names" 2>/dev/null || [ "$?" = 1 ]; then read -r tree < "$names" || exit 1\n` +
      `  else tree=${word(to)}; base=$(git merge-base HEAD ${word(to)}) || base=; fi\n`
    : `  tree=${word(to)}\n`) +
  '  git diff -z --name-only --no-renames --diff-filter=A HEAD "$tree" > "$names" || exit 1\n' +
  `  taken=$(${eachPath(["to", "base"], IN_THE_WAY, ['"$tree"', '"$base"'])} < "$names") || exit 1\n` +
  '  [ -n "$taken" ] || exit 0\n' +
  "  printf 'error: The following untracked working tree files would be overwritten by merge:\\n%s\\nPlease move or remove them first.\\n' \"$(printf '%s\\n' \"$taken\" | sort -u)\" >&2; exit 1 )";

/**
 * A copy at `to`, its uncommitted edits kept: Git refuses where `to` changes an edited file. A
 * merge left open in a copy with no changes holds nothing, and its record alone would refuse.
 */
export const resetKeeping = (seat: CrewSeat, to: string): string => {
  const at = { lane: seat };
  return (
    `if ${git(at, ["rev-parse", "-q", "--verify", "MERGE_HEAD"])} >/dev/null && [ -z "$(${git(at, ["status", "--porcelain"])} || echo unread)" ]; then ${git(at, ["merge", "--quit"])}; fi\n` +
    `${wayClear(at, to)} && ${git(at, ["reset", "-q", "--keep", to])} || exit 1\n`
  );
};

/**
 * Puts back your tree's paths between `from` and `head` that a stopped move touched, while HEAD
 * still names `from`: what `head` adds goes and what it changes is written again, each only where
 * the move itself left it.
 */
export const putTreeBack = (from: string, head: string): string => {
  const paths = (filter: string) =>
    git("integration", [
      "diff",
      "-z",
      "--name-only",
      "--no-renames",
      `--diff-filter=${filter}`,
      from,
      head,
    ]);
  return (
    `${paths("A")} | ${eachPath(["head"], '  ! held "$head" "$p" cut || rm -f -- "$p" || exit 1\n', [shellQuote(head)])} || exit 1\n` +
    `${paths("DMT")} | ${eachPath(["head"], '  [ ! -d "$p" ] || [ -L "$p" ] || find "$p" -depth -type d -exec rmdir {} + 2>/dev/null\n  if ! stands "$p" || held "$head" "$p" cut; then printf \'%s\\0\' "$p"; fi\n', [shellQuote(head)])} |\n` +
    `  ${git("integration", ["checkout-index", "-f", "-z", "--stdin"])} || exit 1\n`
  );
};

/** Points `$ref` at `$new`; work the ref holds that `$new` does not comes along as a second parent. */
const KEEP_ON_REF =
  'old=$(git rev-parse -q --verify "$ref") || old=\n' +
  'if [ -n "$old" ] && git merge-base --is-ancestor "$new" "$old"; then new=$old\n' +
  'elif [ -n "$old" ] && ! git merge-base --is-ancestor "$old" "$new"; then\n' +
  `  new=$(${git("integration", ["commit-tree"])} "$new^{tree}" -p "$new" -p "$old" -m 'crew: work kept with what was kept before') || exit 1\n` +
  "fi\n" +
  `${git("integration", ["update-ref", shellVariable("ref"), shellVariable("new")])} || exit 1\n`;

/** Keeps the commit `tip` on `ref`, beside what the ref already holds. */
export const keepOnRef = (ref: string, tip: string): string =>
  `ref=${shellQuote(ref)}; new=${shellQuote(tip)}\n` + KEEP_ON_REF;

/** Aborts a copy's open merge, its files as they stand kept on `ref` first: a resolution is work too. */
export const abortMergeKeeping = (seat: CrewSeat, ref: string): string => {
  const at = { lane: seat };
  return (
    `if ${git(at, ["rev-parse", "-q", "--verify", "MERGE_HEAD"])} >/dev/null; then\n` +
    "scratch=$(mktemp -d) || exit 1\n" +
    "trap 'rm -rf \"$scratch\"' EXIT\n" +
    `new=$(cd ${root(at)} && export GIT_INDEX_FILE="$scratch/index" && git read-tree HEAD && ${git("integration", ["add", "-A"])} &&\n` +
    `  tree=$(git write-tree) && ${git("integration", ["commit-tree", shellVariable("tree"), "-p", "HEAD", "-m", "crew: an open merge kept as it stood"])}) || exit 1\n` +
    `ref=${shellQuote(ref)}\n` +
    KEEP_ON_REF +
    `${git(at, ["merge", "--abort"])} || exit 1\n` +
    "fi\n"
  );
};

/** Where the save before a deploy keeps a copy's uncommitted and untracked work. */
const savedRef = (name: string): string => `refs/t3/crew/saved/${name}`;

/** Where a copy is made, so what stands at its place is whole and owes nothing to a save. */
const makingOf = (seat: CrewSeat): string => `.crew/.new-${laneName(seat)}`;

/**
 * Makes a copy on `branch`, new from `from` where given, with the work a deploy's save holds for the
 * tip it is on, and puts it at its place in one step, only while nothing stands there: the save goes after. Its
 * `.git` file names its record relative to it, as the zcp container reaches it at another path.
 */
export const makeCopy = (seat: CrewSeat, branch: string, from?: ShellVariable): string => {
  const making = shellQuote(makingOf(seat));
  const place = shellQuote(laneDirectory(seat));
  const ref = savedRef(laneName(seat));
  const at = (args: ReadonlyArray<string | ShellVariable>) =>
    `( cd ${making} && ${git("integration", args)} )`;
  return (
    `${git("integration", from === undefined ? ["worktree", "add", "-q", makingOf(seat), branch] : ["worktree", "add", "-q", makingOf(seat), "-b", branch, from])} || exit 1\n` +
    `record=$( ${at(["rev-parse", "--absolute-git-dir"])}) || exit 1\n` +
    `printf 'gitdir: ../../.git/worktrees/%s\\n' "\${record##*/}" > ${making}/.git || exit 1\n` +
    `base=$(${git("integration", ["rev-parse", "-q", "--verify", `${ref}^`])}) || base=\n` +
    `[ "$base" = "$( ${at(["rev-parse", "HEAD"])})" ] || base=\n` +
    `[ -z "$base" ] || { ${at(["read-tree", "-u", "--reset", ref])} && ${at(["read-tree", "HEAD"])}; } || exit 1\n` +
    `{ [ ! -e ${place} ] && [ ! -L ${place} ]; } || { printf 'crew: files were written to %s while its copy was made\\n' ${place} >&2; exit 1; }\n` +
    `printf '%s\\n' "$(pwd -P)"/${shellQuote(`${laneDirectory(seat)}/.git`)} > "$record/gitdir" && mv ${making} ${place} || exit 1\n` +
    // An older save it was joined to holds work of another tip: that one stays.
    `if [ -n "$base" ]; then older=$(${git("integration", ["rev-parse", "-q", "--verify", `${ref}^2`])}) || older=\n` +
    `  if [ -n "$older" ]; then ${git("integration", ["update-ref", ref, shellVariable("older")])}; else ${git("integration", ["update-ref", "-d", ref])}; fi || exit 1\nfi\n`
  );
};

/**
 * Sets `$saved` to what a save holds of a copy that is not at its place: `yes` where it was made on
 * the tip the branch is at, `old` where work was committed past it. A copy that stands has its work.
 */
export const readSaved = (seat: CrewSeat, tip: ShellVariable): string =>
  `saved=; if ! ${laneStands(seat)} && base=$(${git("integration", ["rev-parse", "-q", "--verify", `${savedRef(laneName(seat))}^`])}); then\n` +
  `  saved=old; [ "$base" != ${word(tip)} ] || saved=yes\n` +
  "fi\n";

/** Lets go a copy's save, if there is one. */
export const dropSaved = (seat: CrewSeat): string =>
  `! ${git("integration", ["rev-parse", "-q", "--verify", savedRef(laneName(seat))])} >/dev/null || ${git("integration", ["update-ref", "-d", savedRef(laneName(seat))])} || exit 1\n`;

/** Where a check's files stand aside: beside the copy, so moving them takes no space. */
const asideOf = (name: string): string => `.aside-${name}`;

const KEEP_PATH = 'case "$p" in */*) mkdir -p -- "$kept/${p%/*}" ;; esac && mv -- "$p" "$kept/$p"';

/**
 * Moves the files set aside in `$aside` back into the copy the script stands in, and the folder goes
 * once none is left; `$stuck` names the rest. A check keeps its conflicting output in `$kept`.
 */
const PUT_BACK = `stuck=$(${eachPath(
  ["aside", "kept"],
  '  p=${p%/}; from="$aside/files/$p"\n' +
    '  stands "$from" || continue\n' +
    '  parent=$p; while [ "${parent%/*}" != "$parent" ]; do\n' +
    '    parent=${parent%/*}; if [ -L "$parent" ]; then printf \'%s\\n\' "$p"; continue 2; fi\n' +
    "  done\n" +
    '  if stands "$p"; then\n' +
    '    if [ -z "$kept" ] && [ -f "$from" ] && [ -f "$p" ] && [ ! -L "$from" ] && [ ! -L "$p" ] && cmp -s "$from" "$p" && { if [ -x "$from" ]; then [ -x "$p" ]; else [ ! -x "$p" ]; fi; }; then rm -f -- "$from"; continue; fi\n' +
    `    if [ -z "$kept" ] || ! { ${KEEP_PATH}; }; then printf '%s\\n' "$p"; continue; fi\n` +
    "  fi\n" +
    '  case "$p" in */*) mkdir -p -- "${p%/*}" ;; esac && mv -n -- "$from" "$p" && ! stands "$from" || printf \'%s\\n\' "$p"\n',
  ['"$aside"', '"$kept"'],
)} < "$aside/list") || stuck=all\n[ -n "$stuck" ] || rm -rf "$aside"\n`;

/** In a copy: puts back what a check that was killed left aside; a check still running keeps its own. */
const putBackLeft = (name: string): string =>
  `for aside in ../${asideOf(name)}.*; do\n` +
  '  [ -d "$aside" ] || continue\n' +
  '  check=$(cat "$aside/check" 2>/dev/null)\n' +
  '  if [ -n "$check" ] && kill -0 "$check" 2>/dev/null && { [ ! -e "/proc/$check/cmdline" ] || grep -q crew-check-exit "/proc/$check/cmdline"; }; then continue; fi\n' +
  '  [ -f "$aside/list" ] || { rm -rf "$aside"; continue; }\n' +
  "  kept=\n" +
  PUT_BACK +
  "done\n";

/** Puts back into a copy what a killed check left aside, before what the copy holds is read. */
export const putAsideBack = (seat: CrewSeat): string =>
  `( cd ${shellQuote(laneDirectory(seat))} && {\n${putBackLeft(laneName(seat))}} ) 2>/dev/null\n`;

/** Whether files a check set aside are still out of the copy. */
export const asideStands = (seat: CrewSeat): string =>
  `[ -n "$(find .crew -maxdepth 1 -name ${shellQuote(`${asideOf(laneName(seat))}.*`)} 2>/dev/null)" ]`;

/** Lets go what a check left aside: the person discards the copy. */
export const dropAside = (seat: CrewSeat): string =>
  `rm -rf .crew/${asideOf(laneName(seat))}.* || exit 1\n`;

/**
 * A check judges the committed tree, the one that lands: the copy's untracked (not ignored) files
 * are moved aside while it runs and moved back after, so none can make it pass. Ignored files
 * — dependencies, build caches — stay. Files that cannot be moved aside end it as `failed` says.
 */
export const setUntrackedAside = (seat: CrewSeat, failed: string): string =>
  "aside=; stuck=\n" +
  'if [ "$(git rev-parse --show-toplevel 2>/dev/null)" = "$(pwd -P)" ]; then\n' +
  putBackLeft(laneName(seat)) +
  `  aside=$(mktemp -d ../${asideOf(laneName(seat))}.XXXXXX) && mkdir "$aside/files" && printf '%s' $$ > "$aside/check" &&\n` +
  '  git ls-files -z --others --exclude-standard > "$aside/list.new" && mv -f "$aside/list.new" "$aside/list" ||\n' +
  `  { [ -z "$aside" ] || rm -rf "$aside"; ${failed}; }\n` +
  `  ${eachPath(
    ["aside"],
    '  p=${p%/}; stands "$p" || continue\n' +
      '  case "$p" in */*) mkdir -p -- "$aside/files/${p%/*}" ;; esac && mv -- "$p" "$aside/files/$p" || exit 1\n',
    ['"$aside"'],
  )} < "$aside/list" || { kept=\n${PUT_BACK}${failed}; }\n` +
  "fi\n";

/** Leaves in `$rewrote` the tracked files that no longer hold the commit's content, one a line. */
export const putUntrackedBack =
  'if [ -n "$aside" ]; then\n' +
  "  rewrote=$(git -c core.quotePath=false diff --name-only HEAD)\n" +
  '  kept=; if [ -s "$aside/list" ]; then\n' +
  '    common=$(git rev-parse --path-format=absolute --git-common-dir) && kept=$(mktemp -d "$common/crew-check.XXXXXX") || kept=\n' +
  "  fi\n" +
  PUT_BACK +
  '  [ -z "$kept" ] || rmdir "$kept" 2>/dev/null || { { printf \'The check kept its output in %s.\\n\\n\' "$kept"; cat "$log"; } > "$log.kept" && mv -f "$log.kept" "$log"; }\n' +
  "fi\n";

/**
 * Files laid over a tree in the index: ends the script, naming them, where `$whole` no longer holds
 * a path of `$under` with the same bytes, since one tree holds one file of a name.
 */
const ALL_FITTED =
  `raw=$(${git("integration", ["diff", "--raw", "--no-abbrev", "--no-renames", "--diff-filter=DMT", shellVariable("under"), shellVariable("whole")])}) || exit 1\n` +
  "taken=$(printf '%s\\n' \"$raw\" | awk -F '\\t' '{ split($1, f, \" \"); if (f[3] != f[4] || substr(f[1], 2, 3) != substr(f[2], 1, 3)) print $2 }') || exit 1\n" +
  '[ -z "$taken" ] || { printf \'crew: %s holds other files than the saved work under these names:\\n%s\\n\' "$(pwd -P)" "$taken" >&2; exit 1; }\n';

/**
 * The save zcp runs before a deploy pushes the service, `<git-common-dir>/t3-crew-save`. A
 * redeploy keeps `.git` and loses `.crew/`, so each copy's uncommitted and untracked work, with what
 * a check set aside, becomes a commit on {@link savedRef}, built in a scratch index: the copy, its
 * branch and its index stay as they were. A clean copy drops its save. A save that fails stops the
 * deploy, and so does a file set aside whose place in the copy another took: one save holds one.
 */
export const SAVE_SCRIPT =
  "#!/bin/sh\n" +
  "# Zerops Mate's crew: zcp runs this before a deploy pushes this service.\n" +
  "unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES\n" +
  'cd "$(dirname "$0")/.." || exit 1\n' +
  "scratch=$(mktemp -d) || exit 1\n" +
  "trap 'rm -rf \"$scratch\"' EXIT\n" +
  "for copy in .crew/*; do\n" +
  '  [ -f "$copy/.git" ] || continue\n' +
  `  ref=${savedRef("")}\${copy#.crew/}\n` +
  '  rm -f "$scratch/index"\n' +
  `  ( cd "$copy" && export GIT_INDEX_FILE="$scratch/index" && ${git("integration", ["read-tree", "HEAD"])} && ${git("integration", ["add", "-A"])} || exit 1\n` +
  "    directory=$(git rev-parse --absolute-git-dir) || exit 1\n" +
  `    for aside in "../.aside-\${copy#.crew/}".*/files; do\n` +
  '      [ -d "$aside" ] && [ -n "$(ls -A "$aside")" ] || continue\n' +
  '      ( cd "$aside" || exit 1\n' +
  "      under=$(git write-tree) || exit 1\n" +
  '      export GIT_DIR="$directory" GIT_WORK_TREE=.\n' +
  `      ${git("integration", ["add", "-f", "--ignore-removal", "."])} && whole=$(git write-tree) || exit 1\n` +
  ALL_FITTED +
  "      ) || exit 1\n" +
  "    done\n" +
  `    tree=$(${git("integration", ["write-tree"])}) &&\n` +
  `    if [ "$tree" = "$(${git("integration", ["rev-parse", "HEAD^{tree}"])})" ]; then\n` +
  `      ! ${git("integration", ["rev-parse", "-q", "--verify", shellVariable("ref")])} >/dev/null || ${git("integration", ["update-ref", "-d", shellVariable("ref")])}\n` +
  "    else\n" +
  `      commit=$(${git("integration", ["commit-tree", shellVariable("tree"), "-p", "HEAD", "-m", "crew: work saved before a deploy"])}) && ${git("integration", ["update-ref", shellVariable("ref"), shellVariable("commit")])}\n` +
  "    fi\n" +
  "  ) || { printf 'crew: %s could not be saved before the deploy\\n' \"$copy\" >&2; exit 1; }\n" +
  "done\n";

/**
 * Takes a directory from a copy's place in one step, so a removal cut short leaves no half copy to
 * be read as one with work in it. One with its own link to Git was read before. One without it is
 * what an unfinished removal or a write after a deploy left: files its branch does not hold become
 * a save, which the copy takes back when it is made again; one that does not fit beside a save stops it.
 */
export const takeDirectoryAway = (seat: CrewSeat, branch: string): string => {
  const directory = shellQuote(laneDirectory(seat));
  const gone = shellQuote(`.crew/.gone-${laneName(seat)}`);
  return (
    `rm -rf ${gone} ${shellQuote(makingOf(seat))} || exit 1\n` +
    `if [ -d ${directory} ] && ! ${laneStands(seat)}; then (\n` +
    "scratch=$(mktemp -d) || exit 1\n" +
    "trap 'rm -rf \"$scratch\"' EXIT\n" +
    `ref=${savedRef(laneName(seat))}; save=$(git rev-parse -q --verify "$ref") || save=\n` +
    `tip=$(git rev-parse -q --verify ${shellQuote(`refs/heads/${branch}`)}) || tip=$(git rev-parse HEAD) || exit 1\n` +
    "directory=$(git rev-parse --absolute-git-dir) || exit 1\n" +
    `export GIT_DIR="$directory" GIT_WORK_TREE=. GIT_INDEX_FILE="$scratch/index"\n` +
    `under=$tip; [ -z "$save" ] || [ "$(git rev-parse "$save^1")" != "$tip" ] || under=$save\n` +
    `cd ${directory} && ${git("integration", ["read-tree", shellVariable("under")])} && ${git("integration", ["add", "--ignore-removal", "."])} &&\n` +
    "  whole=$(git write-tree) || exit 1\n" +
    `if [ "$under" = "$save" ]; then\n${ALL_FITTED}fi\n` +
    'git ls-files -z --others --directory --no-empty-directory > "$scratch/left" || exit 1\n' +
    'if [ -s "$scratch/left" ]; then\n' +
    `  kept=$(mktemp -d "$directory"/${shellQuote(`crew-left-${laneName(seat)}.XXXXXX`)}) || exit 1\n` +
    `  ${eachPath(["kept"], `  p=\${p%/}; ${KEEP_PATH} || exit 1\n`, ['"$kept"'])} < "$scratch/left" || exit 1\n` +
    "fi\n" +
    '[ "$whole" != "$(git rev-parse "$tip^{tree}")" ] || exit 0\n' +
    'set --; [ -z "$save" ] || [ "$under" = "$save" ] || set -- -p "$save"\n' +
    `commit=$(${git("integration", ["commit-tree", shellVariable("whole"), "-p", shellVariable("tip")])} "$@" -m 'crew: files left where a copy stood') && ${git("integration", ["update-ref", shellVariable("ref"), shellVariable("commit")])}\n` +
    ") || exit 1; fi\n" +
    `[ ! -e ${directory} ] || mv ${directory} ${gone} || exit 1\n` +
    `rm -rf ${gone} || exit 1\n`
  );
};
