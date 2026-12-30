import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootArg = process.argv.slice(2).find((arg) => !arg.startsWith("--"));

const ROOT = resolve(rootArg ?? join(dirname(fileURLToPath(import.meta.url)), ".."));

const SELF = fileURLToPath(import.meta.url);

const EXTENSIONS = new Set([
  ".md",
  ".mdc",
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".json",
  ".yml",
  ".yaml",
  ".sh",
  ".css",
]);

const MARKDOWN = new Set([".md", ".mdc"]);

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "dist-web",
  "build",
  "coverage",
  "test-results",
  "playwright-report",
  ".claude",
]);

const SKIP_PATHS = new Set([
  join(ROOT, ".agents", "skills"),
  join(ROOT, "tools", "oxlint", "anti-slop"),
  join(ROOT, "scripts", "check-doc-refs.test.ts"),
]);

const CITATION =
  /(?<![\w./-])((?:[\w.-]+\/)*([\w.-]+\.md))`?(?:\]\(([^)\s]*)\))?\s*§\s*(?=([^\n]*))/g;

const REPO_PATH =
  /(?<![\w./@~$:-])((?:packages|examples|docs|scripts|tools|\.github)\/[\w.@/+~*<>{}$=-]*)([(\\[|?]?)/g;

const PATTERN = /[*<>{}$]|\.\.\./;

const EXAMPLE_PATHS = [
  /(^|\/)(dist|dist-web|build|coverage|test-results|playwright-report|desktop-results|node_modules)(\/|$)/,
  /(^|\/)\.env(\.[\w-]+)?$/,
  /--release_created$/,
];

const EXAMPLE_SOURCES = [/(^|\/)UPSTREAM\.md$/, /(^|\/)CHANGELOG\.md$/];

const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;

const LINK = /\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;

const TITLE_END = /\s*(?:→|->|[()[\]{}"'“”「」『』,;:、。*`]|\.(?:\s|$)|\s[—/-]\s|$)/u;

function walk(dir, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);

    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && !SKIP_PATHS.has(path)) walk(path, out);
    } else if (
      entry.isFile() &&
      EXTENSIONS.has(extname(entry.name)) &&
      path !== SELF &&
      !SKIP_PATHS.has(path)
    ) {
      out.push(path);
    }
  }

  return out;
}

function stripFences(text) {
  let fence = null;

  return text
    .split("\n")
    .map((line) => {
      const open = /^\s*(`{3,}|~{3,})/.exec(line);

      if (fence) {
        if (open && open[1][0] === fence[0] && open[1].length >= fence.length) fence = null;

        return "";
      }

      if (open) {
        fence = open[1];

        return "";
      }

      return line;
    })
    .join("\n");
}

const plain = (s) =>
  s
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/[`*]/g, "")
    .trim();

const norm = (s) =>
  plain(s)
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[\s.:]+$/, "");

const cut = (s) => norm(s.split(TITLE_END)[0]);

function slugs(headings) {
  const seen = new Map();
  const out = new Set();

  for (const h of headings) {
    const base = plain(h)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
      .replace(/ /g, "-");

    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.add(n === 0 ? base : `${base}-${n}`);
  }

  return out;
}

const docCache = new Map();

function readDoc(path) {
  let doc = docCache.get(path);

  if (doc) return doc;
  const text = stripFences(readFileSync(path, "utf8"));
  const headings = [];
  const labels = [];

  for (const line of text.split("\n")) {
    const h = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);

    if (h) headings.push(h[1]);
    const b = /^\s*(?:[-*+]\s+|\d+[.)]\s+|>\s*)*\*\*(.+?)\*\*/.exec(line);

    if (b) labels.push(b[1]);
    const n = /^\s{0,3}(\d+)[.)]\s/.exec(line);

    if (n) labels.push(n[1]);
  }

  const titles = [...headings, ...labels].flatMap((t) => {
    const unnumbered = t.replace(/^\d+(?:\.\d+)*\.?\s+/, "");

    return [norm(t), cut(t), norm(unnumbered), cut(unnumbered)];
  });

  doc = { slugs: slugs(headings), titles };
  docCache.set(path, doc);

  return doc;
}

function mdFilesUnder(dir) {
  return existsSync(dir) ? walk(dir, []).filter((p) => MARKDOWN.has(extname(p))) : [];
}

let leafIndex = null;

function leavesNamed(basename) {
  if (!leafIndex) {
    leafIndex = new Map();

    for (const p of mdFilesUnder(join(ROOT, "docs"))) {
      const name = p.slice(p.lastIndexOf("/") + 1);
      leafIndex.set(name, [...(leafIndex.get(name) ?? []), p]);
    }
  }

  return leafIndex.get(basename) ?? [];
}

const isFile = (p) => existsSync(p) && statSync(p).isFile();

function citedFiles(written, basename, link, from) {
  const tries = [];

  if (link && /\.md(#|$)/.test(link)) tries.push(resolve(dirname(from), link.split("#")[0]));

  if (written.includes("/")) {
    tries.push(join(ROOT, written), join(ROOT, "docs", written), resolve(dirname(from), written));
  } else {
    tries.push(join(ROOT, written), resolve(dirname(from), written));
  }

  const hit = tries.find(isFile);

  return hit ? [hit] : leavesNamed(basename);
}

const titleCache = new Map();

function citedTitles(files) {
  const key = files.join("\n");
  let titles = titleCache.get(key);

  if (titles) return titles;

  const all = files.flatMap((f) => [f, ...mdFilesUnder(f.slice(0, -3))]);

  titles = all.flatMap((p) => readDoc(p).titles);
  titleCache.set(key, titles);

  return titles;
}

const boundaryPrefix = (long, short) =>
  long.startsWith(short) &&
  (long.length === short.length ||
    /[\s\p{P}]/u.test(long[short.length]) ||
    /[^\p{ASCII}]/u.test(short.at(-1) + long[short.length]));

const titleResolves = (title, titles) =>
  titles.some((t) => t && (boundaryPrefix(title, t) || boundaryPrefix(t, title)));

function citationFindings(path, text, where) {
  const findings = [];

  for (const m of text.matchAll(CITATION)) {
    const [, written, basename, link, rest] = m;
    const title = cut(rest);

    if (!title) continue;
    const files = citedFiles(written, basename, link, path);

    if (files.length > 0 && !titleResolves(title, citedTitles(files))) {
      findings.push(`${where(m.index)}: ${basename} § "${title}" matches no heading or bold label`);
    }
  }

  return findings;
}

function pathExists(named, from) {
  for (let dir = dirname(from); dir.startsWith(ROOT); dir = dirname(dir)) {
    const full = join(dir, named);

    if (existsSync(full)) return true;

    if (dir === ROOT) break;
  }

  return false;
}

function pathFindings(path, text, where) {
  const rel = relative(ROOT, path);

  if (EXAMPLE_SOURCES.some((re) => re.test(rel))) return [];
  const isTest = TEST_FILE.test(rel);
  const findings = [];

  for (const m of text.matchAll(REPO_PATH)) {
    const named = m[1].replace(/[.:]+$/, "");

    if (m[2] || PATTERN.test(named)) continue;

    if (EXAMPLE_PATHS.some((re) => re.test(named))) continue;

    if (isTest && /["']/.test(text[m.index - 1])) continue;

    if (!pathExists(named, path)) findings.push(`${where(m.index)}: path ${named} does not exist`);
  }

  return findings;
}

function linkFinding(path, target, isMd) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("/")) return null;
  const [filePart, anchor] = target.split("#", 2);

  if (!isMd && !/\.mdc?$/.test(filePart)) return null;
  const dest = filePart ? resolve(dirname(path), decodeURIComponent(filePart)) : path;

  if (!existsSync(dest)) return `link to missing file ${target}`;

  if (!anchor || !MARKDOWN.has(extname(dest)) || !statSync(dest).isFile()) return null;

  if (readDoc(dest).slugs.has(decodeURIComponent(anchor).toLowerCase())) return null;

  return `anchor #${anchor} matches no heading in ${relative(ROOT, dest)}`;
}

export function checkText(path, rawText) {
  const isMd = MARKDOWN.has(extname(path));
  const text = isMd ? stripFences(rawText) : rawText;
  const rel = relative(ROOT, path);
  const where = (index) => `${rel}:${text.slice(0, index).split("\n").length}`;

  const findings = [...citationFindings(path, text, where), ...pathFindings(path, text, where)];

  const linkText = isMd ? text.replace(/`[^`\n]*`/g, (c) => " ".repeat(c.length)) : text;

  for (const m of linkText.matchAll(LINK)) {
    const finding = linkFinding(path, m[1], isMd);

    if (finding) findings.push(`${where(m.index)}: ${finding}`);
  }

  return findings;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = walk(ROOT, []);
  const findings = files.flatMap((p) => checkText(p, readFileSync(p, "utf8")));

  for (const f of findings) console.error(f);

  if (findings.length > 0) {
    console.error(`check:docs: ${findings.length} broken reference(s) in ${files.length} files`);
    process.exit(1);
  }

  console.log(`check:docs: ${files.length} files, no broken references`);
}
