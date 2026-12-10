import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as core from '@actions/core';
import { collectSnapshot } from '../collect/collect';
import { readSnapshot, writeOutputs } from './files';
import { commitIfChanged } from './git';
import { readInputs } from './inputs';
import { run, type RunResult } from './run';
import { sendPing } from './telemetry';
import { VERSION } from './version';
import { whatsNewNotice, workflowPathFromRef } from './whats-new';

const SUMMARY: Record<RunResult['status'], string> = {
  fresh: 'Cards updated from fresh data.',
  unchanged: 'Data unchanged since the last run.',
  stale: 'Cards re-rendered from the last good snapshot.',
};

/** Points to the page's what's-new tour when the running workflow predates options added since. Never fails the run. */
async function noticeWhatsNew(): Promise<void> {
  try {
    const path = workflowPathFromRef(process.env.GITHUB_WORKFLOW_REF);
    if (path === null) return core.debug('No GITHUB_WORKFLOW_REF: skipping the what\'s-new notice.');
    const text = await readFile(join(process.env.GITHUB_WORKSPACE ?? '.', path), 'utf8');
    const notice = whatsNewNotice(text, process.env.GITHUB_REPOSITORY_OWNER ?? '');
    if (notice !== null) core.notice(notice);
  } catch (err) {
    core.debug(`What's-new notice skipped: ${err instanceof Error ? err.message : String(err)}`);
  }
}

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
      commit: (changed) => commitIfChanged(changed),
      warn: (msg) => core.warning(msg),
      now,
    });
    core.info(`${SUMMARY[result.status]} ${result.committed ? 'Committed and pushed.' : 'Nothing to commit.'}`);
    await noticeWhatsNew();
  } catch (err) {
    core.setFailed(err instanceof Error ? err.message : String(err));
  }
}

await main();
