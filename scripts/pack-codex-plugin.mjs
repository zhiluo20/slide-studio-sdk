#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pluginDir = join(repoRoot, 'plugins', 'codex', 'slide-studio');
const adapterDir = join(repoRoot, 'adapters', 'mcp');
const dshDir = join(repoRoot, 'plugins', 'deepseek-harness');
const marketplacePath = join(repoRoot, '.agents', 'plugins', 'marketplace.json');
const releaseDir = join(repoRoot, 'release');

async function validate() {
  const rootManifest = JSON.parse(await readFile(join(pluginDir, 'plugin.json'), 'utf8'));
  const legacyManifest = JSON.parse(await readFile(join(pluginDir, '.codex-plugin', 'plugin.json'), 'utf8'));
  const mcpConfig = JSON.parse(await readFile(join(pluginDir, '.mcp.json'), 'utf8'));
  const marketplace = JSON.parse(await readFile(marketplacePath, 'utf8'));

  if (rootManifest.name !== legacyManifest.name || rootManifest.version !== legacyManifest.version) {
    throw new Error('Root plugin.json and .codex-plugin/plugin.json name/version mismatch.');
  }
  if (!mcpConfig.mcpServers?.['slide-studio']) {
    throw new Error('.mcp.json missing slide-studio entry.');
  }
  if (!marketplace.plugins?.some(p => p.name === rootManifest.name)) {
    throw new Error('marketplace.json missing plugin entry.');
  }
  for (const rel of [
    'assets/icon.png',
    'assets/logo.png',
    'skills/slide-studio-deck/SKILL.md',
    'skills/slide-studio-assets/SKILL.md',
    'skills/slide-studio-live/SKILL.md',
  ]) {
    await stat(join(pluginDir, rel));
  }
  return { rootManifest, legacyManifest };
}

async function zipDirectory(sourceDir, outputZip) {
  await mkdir(dirname(outputZip), { recursive: true });
  await rm(outputZip, { force: true });
  execFileSync('zip', ['-r', '-q', outputZip, '.'], { cwd: sourceDir });
}

// Keep DeepSeek Harness bundled live-bridge.mjs strictly in sync with adapters/mcp/bin/live-bridge.mjs
await mkdir(join(dshDir, 'lib'), { recursive: true });
await cp(join(adapterDir, 'bin', 'live-bridge.mjs'), join(dshDir, 'lib', 'live-bridge.mjs'));

const { rootManifest, legacyManifest } = await validate();
const version = rootManifest.version;
const stage = await mkdtemp(join(tmpdir(), 'slide-studio-codex-pack-'));

try {
  // 1. Standalone Desktop bundle (Skills + bundled ./mcp/ server with vendored node_modules, zero npm 404!)
  const desktopStage = join(stage, 'desktop');
  await cp(pluginDir, desktopStage, { recursive: true });
  const bundledMcp = join(desktopStage, 'mcp');
  await mkdir(join(bundledMcp, 'bin'), { recursive: true });
  await cp(join(adapterDir, 'package.json'), join(bundledMcp, 'package.json'));
  await cp(join(adapterDir, 'bin', 'slide-studio-mcp.mjs'), join(bundledMcp, 'bin', 'slide-studio-mcp.mjs'));
  await cp(join(adapterDir, 'bin', 'live-bridge.mjs'), join(bundledMcp, 'bin', 'live-bridge.mjs'));
  await cp(join(adapterDir, 'node_modules'), join(bundledMcp, 'node_modules'), { recursive: true, dereference: true });

  const standaloneMcpJson = {
    mcpServers: {
      'slide-studio': {
        command: 'node',
        args: ['./mcp/bin/slide-studio-mcp.mjs', '--live'],
        cwd: '.',
        env_vars: [
          'SLIDE_STUDIO_LIVE_MCP',
          'SLIDE_STUDIO_LIVE_URL',
          'SLIDE_STUDIO_LIVE_TOKEN',
          'SLIDE_STUDIO_LIVE_DISCOVERY',
        ],
      },
    },
  };
  await writeFile(join(desktopStage, '.mcp.json'), JSON.stringify(standaloneMcpJson, null, 2) + '\n');

  const desktopZip = join(releaseDir, `slide-studio-codex-desktop-${version}.zip`);
  await zipDirectory(desktopStage, desktopZip);

  // 2. OpenAI Curated Directory bundle (Skills + CLI, no local stdio .mcp.json allowlist blocker)
  const curatedStage = join(stage, 'curated');
  await cp(pluginDir, curatedStage, { recursive: true });
  await rm(join(curatedStage, '.mcp.json'), { force: true });

  const curatedRoot = structuredClone(rootManifest);
  delete curatedRoot.mcpServers;
  if (curatedRoot.extensions?.['com.openai']) {
    delete curatedRoot.extensions['com.openai'].mcpServerMappings;
  }
  await writeFile(join(curatedStage, 'plugin.json'), JSON.stringify(curatedRoot, null, 2) + '\n');

  const curatedLegacy = structuredClone(legacyManifest);
  delete curatedLegacy.mcpServers;
  await writeFile(join(curatedStage, '.codex-plugin', 'plugin.json'), JSON.stringify(curatedLegacy, null, 2) + '\n');

  const curatedZip = join(releaseDir, `slide-studio-codex-curated-${version}.zip`);
  await zipDirectory(curatedStage, curatedZip);

  // 3. Standalone DeepSeek Harness plugin zip/bundle (self-contained with vendored @slidestudio/sdk + lib/live-bridge.mjs)
  const dshStage = join(stage, 'dsh');
  await mkdir(join(dshStage, 'node_modules', '@slidestudio'), { recursive: true });
  for (const rel of ['package.json', 'index.mjs', 'lib', 'skills', 'README.md', 'cordis.patch.example.yml', 'dsh-mcp-market.entry.json']) {
    await cp(join(dshDir, rel), join(dshStage, rel), { recursive: true });
  }
  await cp(join(adapterDir, 'node_modules', '@slidestudio', 'sdk'), join(dshStage, 'node_modules', '@slidestudio', 'sdk'), {
    recursive: true,
    dereference: true,
  });
  await cp(join(repoRoot, 'node_modules', 'zod'), join(dshStage, 'node_modules', 'zod'), { recursive: true, dereference: true });
  await cp(join(repoRoot, 'node_modules', 'fflate'), join(dshStage, 'node_modules', 'fflate'), { recursive: true, dereference: true });
  await cp(join(repoRoot, 'node_modules', 'saxes'), join(dshStage, 'node_modules', 'saxes'), { recursive: true, dereference: true });
  await cp(join(repoRoot, 'node_modules', 'xmlchars'), join(dshStage, 'node_modules', 'xmlchars'), { recursive: true, dereference: true });
  const dshZip = join(releaseDir, `dsh-plugin-slide-studio-${version}.zip`);
  await zipDirectory(dshStage, dshZip);

  console.log(JSON.stringify({
    ok: true,
    version,
    curatedZip,
    desktopZip,
    dshZip,
  }, null, 2));
} finally {
  await rm(stage, { recursive: true, force: true });
}
