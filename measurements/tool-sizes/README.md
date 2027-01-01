# MCP server tool definition sizes

How much of an agent's context each MCP server's tool definitions take, measured the same way for every server. These are the numbers behind the "Measured tool sizes" table in [Best MCP Servers for 2027](https://www.testmuai.com/blog/best-mcp-servers/#measured-tool-sizes).

| File | What it is |
|---|---|
| [`results-2026-12-08.csv`](results-2026-12-08.csv) | The published measurement: 15 servers, December 8, 2026 |
| [`measure.mjs`](measure.mjs) | The script that produces it |
| [`servers.json`](servers.json) | The servers and the pinned versions it measures |

## Method

- One `tools/list` call per server through the [MCP Inspector](https://github.com/modelcontextprotocol/inspector) CLI 2.18.0, at the pinned version in `servers.json`, with no account or API key.
- **Definition size** is the UTF-8 byte length of the compact JSON `tools` array (`JSON.stringify(tools)`, no spaces), with no manual adjustment.
- The December 8 run used Node.js 22.23.5 on Linux. All 15 servers answered with MCP protocol version 2025-11-25.

## Re-run it

Needs Node.js 22 or later and [uv](https://docs.astral.sh/uv/) (`uvx` runs the three Python servers).

```bash
# Today's dependency versions: what an agent installing these servers today would load
node measure.mjs

# Reproduce the December 8 run: dependencies as published before December 9
node measure.mjs --as-of 2026-12-09 --out repro.csv

# Some servers only
node measure.mjs --only "Fetch,Git"
```

The script writes a CSV with the same columns as the published one and prints a table. It downloads each server through `npx` or `uvx` and starts it only long enough to answer `tools/list`.

## Why two runs can differ

The server versions are pinned, but three things can still change the bytes:

- **Dependencies.** A pinned server can pull newer dependencies. For the Python servers (Git, Time, Fetch), a newer pydantic changes the generated `inputSchema`: on December 31, 2026, Fetch measured 1,332 bytes with that day's dependencies and 1,449 with `--as-of 2026-12-09`. Use `--as-of` to compare with an earlier run.
- **Operating system.** Desktop Commander describes the machine it runs on ("Running on macOS. Default shell: /bin/zsh" plus OS-specific notes), so its size depends on the OS. The published 53,574 bytes is Linux (confirmed on a [TestMu Embody](https://www.testmuai.com/embody/) Ubuntu machine, below); on macOS the same version measures 53,645.
- **Time zone.** The Time server writes the machine's local time zone into its descriptions, so `servers.json` starts it with `--local-timezone Etc/UTC`.

## Check of the published run

`node measure.mjs --as-of 2026-12-09` was re-run twice after publication:

- January 1, 2027, on Linux: a [TestMu Embody](https://www.testmuai.com/embody/) Ubuntu 24.04.5 machine (Node.js 22.14.0), leased for the run, with `measure.mjs` and `servers.json` copied onto it and uv installed there. All 15 published sizes reproduced exactly, tool counts included, Desktop Commander's Linux 53,574 bytes among them.
- December 31, 2026, on macOS (Node.js 22.24.0): 14 of 15 exactly. The fifteenth, Desktop Commander, measured 53,645 bytes because of its macOS text (see above).

## Cite

> TestMu AI, "MCP server tool definition sizes", December 8, 2026. https://github.com/LambdaTest/mcp-server-guide/tree/main/measurements/tool-sizes

The data and script are under this repository's [licence](../../LICENSE).
