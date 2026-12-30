// Walks the notes tour in the desktop host and checks that each step's spotlight sits on its
// target, as e2e/notes-tour.spec.ts does on web. It drives the running app through Lynx DevTool
// with the agent-lynx CLI, and saves a screenshot of each step.
//
//   node desktop/check-tour.mjs [output folder]
//
// It starts the host itself, as `lynxtron .` does, and stops it at the end.

import { execFile, spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { ensureRuntime } from "@lynx-js/lynxtron/runtime-manager";

const run = promisify(execFile);

const require = createRequire(import.meta.url);

const exampleDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const outputDir = path.resolve(process.argv[2] ?? path.join(exampleDir, "desktop-results"));

const agentLynx = require.resolve("agent-lynx/bin");

// The DevTool build of the runtime, started directly rather than through the lynxtron CLI so
// that stopping it stops the window too: on Windows a kill does not reach a child's children.
const { executablePath: lynxtron } = await ensureRuntime({ variant: "devtool" });

/** Same tolerance as the web test: half a logical pixel on any edge. */
const TOLERANCE = 0.5;

function log(message) {
  console.log(`[check-tour] ${message}`);
}

async function cli(...args) {
  const { stdout } = await run(process.execPath, [agentLynx, ...args], {
    cwd: exampleDir,
    maxBuffer: 64 * 1024 * 1024,
  });

  return stdout;
}

async function cdp(method, params = {}) {
  return JSON.parse(await cli("cdp", "-m", method, JSON.stringify(params)));
}

function delay(ms) {
  return new Promise((done) => setTimeout(done, ms));
}

/** Retries `read` until it returns a value other than undefined, or throws its last error. */
async function poll(what, read, { timeout = 20_000, interval = 500 } = {}) {
  const deadline = Date.now() + timeout;
  let failure = null;

  for (;;) {
    try {
      const value = await read();

      if (value !== undefined) return value;
      failure = null;
    } catch (error) {
      failure = error;
    }

    if (Date.now() > deadline) {
      throw new Error(`timed out waiting for ${what}${failure ? `: ${failure.message}` : ""}`);
    }

    await delay(interval);
  }
}

function attributes(node) {
  const list = node.attributes ?? [];
  const map = {};

  for (let index = 0; index < list.length; index += 2) map[list[index]] = list[index + 1];

  return map;
}

function* walk(node) {
  yield node;

  for (const child of node.children ?? []) yield* walk(child);
}

/** Finds the first node matching `#id` or `.class`; Lynx DevTool's querySelector does neither. */
function find(document, selector) {
  for (const node of walk(document.root)) {
    const attrs = attributes(node);

    if (selector.startsWith("#") && attrs.idSelector === selector.slice(1)) return node;

    if (selector.startsWith(".") && (attrs.class ?? "").split(" ").includes(selector.slice(1)))
      return node;
  }

  return null;
}

function text(node) {
  let result = "";

  for (const child of walk(node)) {
    if (child.localName === "raw-text") result += attributes(child).text ?? "";
  }

  return result;
}

async function getDocument() {
  return cdp("DOM.getDocument", { depth: -1 });
}

function quadBox(quad) {
  const xs = [quad[0], quad[2], quad[4], quad[6]];
  const ys = [quad[1], quad[3], quad[5], quad[7]];

  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}

async function box(node, part) {
  const { model } = await cdp("DOM.getBoxModel", { nodeId: node.nodeId });

  return quadBox(model[part]);
}

async function tap(selector) {
  const node = find(await getDocument(), selector);

  if (node === null) throw new Error(`nothing to tap at ${selector}`);
  const target = await box(node, "border");
  const point = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
  const base = { ...point, button: "left", clickCount: 1 };

  await cdp("Input.emulateTouchFromMouseEvent", {
    ...base,
    type: "mousePressed",
    timestamp: Date.now(),
  });
  await cdp("Input.emulateTouchFromMouseEvent", {
    ...base,
    type: "mouseReleased",
    timestamp: Date.now() + 1,
  });
}

/**
 * The spotlight's content box is the rect the tour measured for the target; its padding is the
 * spot padding. The target's border box is what boundingClientRect reports.
 */
async function spotlightGap(document, target) {
  const want = await box(find(document, target), "border");
  const got = await box(find(document, ".pawprint-spotlight"), "content");

  return {
    want,
    got,
    gap: Math.max(
      Math.abs(got.x - want.x),
      Math.abs(got.y - want.y),
      Math.abs(got.width - want.width),
      Math.abs(got.height - want.height),
    ),
  };
}

async function expectStep({ progress, title, target, side }) {
  const result = await poll(`step "${title}" on ${target}`, async () => {
    const document = await getDocument();
    const shownProgress = find(document, ".pawprint-progress");
    const tooltip = find(document, "#pawprint-tooltip");

    if (shownProgress === null || text(shownProgress) !== progress) return undefined;

    if (text(find(document, ".pawprint-title")) !== title) return undefined;

    if (!(attributes(tooltip).style ?? "").includes("opacity:1")) return undefined;

    const measured = await spotlightGap(document, target);

    if (measured.want.width <= 0 || measured.gap >= TOLERANCE) {
      throw new Error(
        `spotlight ${JSON.stringify(measured.got)} is off target ${JSON.stringify(measured.want)}`,
      );
    }

    if (side !== undefined && attributes(tooltip)["data-side"] !== side) {
      throw new Error(`tooltip side is ${attributes(tooltip)["data-side"]}, not ${side}`);
    }

    return measured;
  });

  log(
    `${progress} ${title}: target ${JSON.stringify(result.want)}, spotlight hole ${JSON.stringify(result.got)}`,
  );
}

async function screenshot(name) {
  const file = path.join(outputDir, `${name}.jpeg`);

  await cli("take-screenshot", "-o", file);
  log(`saved ${file}`);
}

function startHost() {
  // The runtime logs every frame's view updates, so its output goes to a file beside the screenshots.
  const output = createWriteStream(path.join(outputDir, "host.log"), { flags: "a" });
  const child = spawn(lynxtron, ["."], { cwd: exampleDir, stdio: ["ignore", "pipe", "pipe"] });

  child.stdout.pipe(output);
  child.stderr.pipe(output);

  child.on("exit", (code, signal) => log(`host exited (${signal ?? code})`));

  return child;
}

function stopHost(child) {
  if (child.exitCode === null && child.signalCode === null) child.kill();
}

async function hasSession() {
  const clients = JSON.parse(await cli("list-clients"));

  if (clients.length === 0) return false;
  const sessions = JSON.parse(await cli("list-sessions", "--client", clients[0].id));

  return sessions.length > 0;
}

/**
 * A fresh install answers DevTool's first connection by turning DevTool on, but lists the page
 * only in windows made after that, so the host is started a second time when no page shows.
 */
async function startHostWithSession() {
  let host = startHost();

  try {
    await poll(
      "the host's page in Lynx DevTool",
      async () => ((await hasSession()) ? true : undefined),
      {
        timeout: 30_000,
      },
    );

    return host;
  } catch {
    log("no page listed; restarting the host once DevTool is on");
    stopHost(host);
    await delay(2_000);
    host = startHost();
    await poll(
      "the host's page in Lynx DevTool",
      async () => ((await hasSession()) ? true : undefined),
      {
        timeout: 60_000,
      },
    );

    return host;
  }
}

await mkdir(outputDir, { recursive: true });

const host = await startHostWithSession();

let failed = false;

try {
  await expectStep({
    progress: "1 of 3",
    title: "Write a note",
    target: "#new-note",
    side: "bottom",
  });
  await screenshot("step-1");

  await tap("#pawprint-next");
  await expectStep({ progress: "2 of 3", title: "Open a note", target: "#note-2" });
  await screenshot("step-2");

  // An interactive step leaves the hole open: a tap on the note reaches the app.
  await tap("#note-2");
  await poll("#note-2 to open", async () =>
    (attributes(find(await getDocument(), "#note-2")).class ?? "").includes("note-opened")
      ? true
      : undefined,
  );
  log("2 of 3: the tap on #note-2 reached the app");

  await tap("#pawprint-next");
  await expectStep({
    progress: "3 of 3",
    title: "Settings live here",
    target: "#tab-settings",
    side: "top",
  });
  await screenshot("step-3");

  await tap("#pawprint-next");
  await poll("the tour to end", async () =>
    find(await getDocument(), ".pawprint-root") === null ? true : undefined,
  );
  log("Done ended the tour");
} catch (error) {
  failed = true;
  console.error(`[check-tour] FAILED: ${error.message}`);
  await screenshot("failure").catch(() => {});
} finally {
  stopHost(host);
  await cli("daemon", "stop").catch(() => {});
}

process.exitCode = failed ? 1 : 0;
