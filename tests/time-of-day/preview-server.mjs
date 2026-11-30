import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStaticServer } from '../offline/serve.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');
const TIME_DIR = resolve(REPO_ROOT, 'bookstore-source/src/time-of-day');

const readLocal = (dir, name) => readFile(resolve(dir, name), 'utf8');

/**
 * Start the standalone time-of-day preview server bound to 127.0.0.1.
 * Serves the worktree's dist-public build plus preview harness and time-of-day modules.
 */
export async function startPreviewServer({
  root = resolve(REPO_ROOT, process.env.STUDY_TIME_DIST ?? 'dist-public'),
  port = Number(process.env.STUDY_TIME_PORT ?? 5327),
} = {}) {
  const releaseInfoText = await readFile(resolve(root, 'release-info.json'), 'utf8');
  const releaseInfo = JSON.parse(releaseInfoText);

  const [
    html,
    controller,
    lighting,
    todIndex,
    todPresets,
    todStorage,
  ] = await Promise.all([
    readLocal(HERE, 'preview.html'),
    readLocal(HERE, 'preview-controller.mjs'),
    readLocal(HERE, 'preview-lighting.mjs'),
    readLocal(TIME_DIR, 'index.mjs'),
    readLocal(TIME_DIR, 'presets.mjs'),
    readLocal(TIME_DIR, 'storage.mjs'),
  ]);

  const js = (body) => ({ type: 'text/javascript; charset=utf-8', body });
  const extras = new Map([
    ['/time-preview.html', { type: 'text/html; charset=utf-8', body: html }],
    ['/time-preview-controller.mjs', js(controller)],
    ['/time-preview-lighting.mjs', js(lighting)],
    ['/time-of-day/index.mjs', js(todIndex)],
    ['/time-of-day/presets.mjs', js(todPresets)],
    ['/time-of-day/storage.mjs', js(todStorage)],
  ]);

  const server = await createStaticServer({ root, port, extras });
  return {
    ...server,
    root,
    releaseInfo,
    previewUrl: new URL('time-preview.html', server.url).href,
  };
}

if (
  import.meta.url === `file://${process.argv[1]?.replaceAll('\\', '/')}` ||
  process.argv[1]?.endsWith('preview-server.mjs')
) {
  const running = await startPreviewServer();
  console.log(running.previewUrl);
  process.once('SIGINT', async () => {
    await running.close();
    process.exit(0);
  });
}
