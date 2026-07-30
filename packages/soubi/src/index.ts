#!/usr/bin/env -S npx tsx

import { runCli } from "./cli/run.js";

process.exitCode = await runCli(process.argv.slice(2));
