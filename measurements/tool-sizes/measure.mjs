#!/usr/bin/env node
// Measures how much context each MCP server's tool definitions take.
//
// For every server in servers.json, at its pinned version, this makes one
// tools/list call through the MCP Inspector CLI, with no account or API key,
// and records the number of tools and the UTF-8 byte length of the compact
// JSON `tools` array (JSON.stringify, no spaces), with no manual adjustment.
//
// Usage:
//   node measure.mjs                      # today's dependency versions
//   node measure.mjs --as-of 2026-12-09   # dependencies as published before that day
//   node measure.mjs --only Fetch,Git     # some servers only
//   node measure.mjs --out results.csv    # CSV path (default: results-<today>.csv)
//
// --as-of sets npm's `before` and uv's `exclude-newer`, so a re-run resolves the
// same dependency versions as an earlier run. Without it, a pinned server can
// still pull newer dependencies (for the Python servers, a newer pydantic
// changes the generated inputSchema).
//
// Needs Node.js 22+ (npx) and uv (uvx) for the Python servers.

import { spawn } from "node:child_process";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const INSPECTOR = "@modelcontextprotocol/inspector@2.18.0";
const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(name);
  return i === -1 ? undefined : argv[i + 1];
};
const asOf = opt("--as-of");
const only = opt("--only")?.split(",").map((s) => s.trim());
const today = new Date().toISOString().slice(0, 10);
const out = opt("--out") ?? join(here, `results-${today}.csv`);

const servers = JSON.parse(readFileSync(join(here, "servers.json"), "utf8"))
  .filter((s) => !only || only.includes(s.server));

const env = { ...process.env };
if (asOf) {
  env.npm_config_before = asOf;
  env.UV_EXCLUDE_NEWER = asOf;
}

function serverCommand(s) {
  const extra = (s.args ?? []).map((a) => a.replace("{tmpdir}", tmpdir()));
  if (s.runner === "npx") return ["npx", "-y", `${s.package}@${s.version}`, ...extra];
  if (s.runner === "uvx") {
    // uvx reuses a cached environment unless the resolution changes, so pass the date on the command too.
    const pin = asOf ? ["--exclude-newer", asOf] : [];
    return ["uvx", ...pin, `${s.package}==${s.version}`, ...extra];
  }
  throw new Error(`unknown runner ${s.runner} for ${s.server}`);
}

// Run npx's own script with this Node binary instead of the `npx` shim, so no shell is involved on any OS
// (on Windows the shim is npx.cmd, which Node only starts through a shell).
function npxCommand() {
  const bin = dirname(realpathSync(process.execPath));
  const candidates = [
    join(bin, "node_modules", "npm", "bin", "npx-cli.js"), // Windows
    join(bin, "..", "lib", "node_modules", "npm", "bin", "npx-cli.js"), // macOS, Linux
  ];
  const cli = candidates.find((c) => existsSync(c));
  return cli ? [process.execPath, [cli]] : ["npx", []];
}

function toolsList(s) {
  // The first run downloads each server, which can take longer than the Inspector's 15 s default.
  const args = ["-y", INSPECTOR, "--cli", ...serverCommand(s), "--method", "tools/list", "--connect-timeout", "180000"];
  return new Promise((resolve, reject) => {
    const [cmd, pre] = npxCommand();
    const p = spawn(cmd, [...pre, ...args], { env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    p.on("close", (code) => {
      if (code !== 0) return reject(new Error(`exit ${code}: ${stderr.trim().split("\n").slice(-3).join(" | ")}`));
      try {
        resolve(JSON.parse(stdout).tools);
      } catch (e) {
        reject(new Error(`could not parse tools/list output: ${e.message}`));
      }
    });
  });
}

const csv = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const rows = [["server", "package", "version", "tools", "definition_bytes", "measured_on", "dependencies_as_of"]];
let failed = 0;
for (const s of servers) {
  try {
    const tools = await toolsList(s);
    const bytes = Buffer.byteLength(JSON.stringify(tools), "utf8");
    rows.push([s.server, s.package, s.version, tools.length, bytes, today, asOf ?? today]);
    console.log(`${s.server.padEnd(26)} ${String(tools.length).padStart(3)} tools ${String(bytes).padStart(8)} bytes`);
  } catch (e) {
    failed++;
    console.error(`${s.server}: ${e.message}`);
  }
}
writeFileSync(out, rows.map((r) => r.map(csv).join(",")).join("\n") + "\n");
console.log(`\nwrote ${out} (${rows.length - 1} servers${failed ? `, ${failed} failed` : ""})`);
process.exit(failed ? 1 : 0);
