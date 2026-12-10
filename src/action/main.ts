import * as core from '@actions/core';
import { collectSnapshot } from '../collect/collect';
import { listFiles, readSnapshot, removeFiles, writeOutputs } from './files';
import { commitIfChanged } from './git';
import { readInputs } from './inputs';
import { run, type RunResult } from './run';
import { sendPing } from './telemetry';
import { VERSION } from './version';

const SUMMARY: Record<RunResult['status'], string> = {
  fresh: 'Cards updated from fresh data.',
  unchanged: 'Data unchanged since the last run.',
  stale: 'Cards re-rendered from the last good snapshot.',
};

async function main(): Promise<void> {
  try {
    const cfg = readInputs((name) => core.getInput(name));
    core.setSecret(cfg.token);
    const now = () => new Date();
    const result = await run(cfg, {
      // run() calls this only when `telemetry` is on; sendPing skips while TELEMETRY_URL is empty.
      ping: () =>
        sendPing({
          repoId: process.env.GITHUB_REPOSITORY_ID,
          version: VERSION,
          theme: cfg.theme,
          debug: (msg) => core.debug(msg),
        }),
      collect: () => collectSnapshot({ ...cfg, now, warn: (msg) => core.warning(msg), info: (msg) => core.info(msg) }),
      readPrev: () => readSnapshot(`${cfg.outputDir}/snapshot.json`, (msg) => core.warning(msg)),
      write: (files) => writeOutputs(files),
      list: (dir) => listFiles(dir),
      remove: (paths) => removeFiles(paths),
      commit: (changed) => commitIfChanged(changed),
      info: (msg) => core.info(msg),
      warn: (msg) => core.warning(msg),
      now,
    });
    core.info(`${SUMMARY[result.status]} ${result.committed ? 'Committed and pushed.' : 'Nothing to commit.'}`);
  } catch (err) {
    core.setFailed(err instanceof Error ? err.message : String(err));
  }
}

await main();
