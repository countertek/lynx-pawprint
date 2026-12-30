import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const BASELINE = "tools/oxlint/pawprint/comment-baseline.json";

const COUNT_CONFIG = "tools/oxlint/pawprint/comment-count.oxlintrc.json";

const SCRIPT_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs", ".jsx"]);

const HASH_EXTENSIONS = new Set([".sh", ".yml", ".yaml", ".toml"]);

const LINT_IGNORED = JSON.parse(
  readFileSync(join(ROOT, ".oxlintrc.json"), "utf8"),
).ignorePatterns.map((pattern) => pattern.replace(/\*\*$/u, ""));

const isSkipped = (file) =>
  file === "pnpm-lock.yaml" ||
  LINT_IGNORED.some((prefix) => {
    const clean = prefix.replace(/^\*\*\//u, "");

    return prefix.startsWith("**/")
      ? file.startsWith(clean) || file.includes(`/${clean}`)
      : file.startsWith(prefix);
  });

const HASH_DIRECTIVE = /^#(!|\s*shellcheck\s|\s*yaml-language-server:)/u;

export function countHashComments(text) {
  return text.split("\n").filter((line) => {
    const trimmed = line.trimStart();

    return trimmed.startsWith("#") && !HASH_DIRECTIVE.test(trimmed);
  }).length;
}

const BLOCK_DIRECTIVE = /^\/\*\s*fallow-ignore(?:-next-line|-file)?(?:\s|$)/u;

export function countBlockComments(text) {
  return (text.match(/\/\*[\s\S]*?\*\//gu) ?? []).filter((block) => !BLOCK_DIRECTIVE.test(block))
    .length;
}

export function countJsoncComments(text) {
  return text.split("\n").filter((line) => line.trimStart().startsWith("//")).length;
}

const OTHER_COUNTERS = new Map([
  ...[...HASH_EXTENSIONS].map((extension) => [extension, countHashComments]),
  [".css", countBlockComments],
  [".json", countJsoncComments],
  [".jsonc", countJsoncComments],
]);

function countOtherComments(file) {
  const counter = OTHER_COUNTERS.get(extname(file));

  return counter && statSync(join(ROOT, file)).isFile()
    ? counter(readFileSync(join(ROOT, file), "utf8"))
    : undefined;
}

function trackedFiles() {
  return execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" })
    .split("\0")
    .filter((file) => file && !isSkipped(file));
}

function otherCounts(files) {
  const counts = new Map();

  for (const file of files) {
    const count = countOtherComments(file);

    if (count) counts.set(file, count);
  }

  return counts;
}

function scriptCounts() {
  const run = spawnSync("pnpm", ["exec", "oxlint", "-c", COUNT_CONFIG, "--format", "json", "."], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    env: {
      ...process.env,
      NODE_OPTIONS: "--experimental-strip-types",
      PAWPRINT_COMMENT_COUNT: "1",
    },
  });

  const report = JSON.parse(run.stdout);
  const counts = new Map();

  for (const diagnostic of report.diagnostics) {
    const count = /^comments: (\d+)$/u.exec(diagnostic.message);

    if (!count) {
      throw new Error(`Unexpected lint finding: ${diagnostic.filename}: ${diagnostic.message}`);
    }

    if (isSkipped(diagnostic.filename)) continue;
    counts.set(diagnostic.filename, Number(count[1]));
  }

  return counts;
}

function readBaseline() {
  return new Map(Object.entries(JSON.parse(readFileSync(join(ROOT, BASELINE), "utf8"))));
}

function writeBaseline() {
  const files = trackedFiles();
  const counts = new Map([...scriptCounts(), ...otherCounts(files)]);
  const sorted = Object.fromEntries([...counts].sort(([a], [b]) => (a < b ? -1 : 1)));

  writeFileSync(join(ROOT, BASELINE), `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(
    `${BASELINE}: ${counts.size} files keep ${[...counts.values()].reduce((sum, n) => sum + n, 0)} comments.`,
  );
}

function check() {
  const files = trackedFiles();
  const tracked = new Set(files);
  const baseline = readBaseline();
  const problems = [];

  for (const [file, count] of otherCounts(files)) {
    const budget = baseline.get(file) ?? 0;

    if (count > budget) problems.push(`${file}: ${count} comments, the ratchet allows ${budget}.`);
  }

  for (const [file, budget] of baseline) {
    if (!tracked.has(file)) {
      problems.push(`${file}: no longer tracked but still has a budget.`);
      continue;
    }

    if (SCRIPT_EXTENSIONS.has(extname(file))) continue;

    const count = countOtherComments(file) ?? 0;

    if (count < budget) {
      problems.push(`${file}: ${count} comments, but the ratchet still allows ${budget}.`);
    }
  }

  if (problems.length > 0) {
    console.error(problems.join("\n"));
    console.error(
      "Delete the new comments, or run `pnpm comments:baseline` after deleting existing ones.",
    );
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "write") writeBaseline();
  else check();
}
