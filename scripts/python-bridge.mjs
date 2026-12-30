import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const script = fileURLToPath(new URL('./repack.py', import.meta.url));

export async function repackInPython(file, chartChanges) {
  const output = file + (chartChanges ? '.edited.python' : '.python');
  const args = ['-B', script, file, output];
  if (chartChanges) args.push('--chart-cells', JSON.stringify(chartChanges));
  await exec(process.env.PYTHON ?? 'python3', args);
  return output;
}

export async function pythonOperation(file, slide, frame = {}) {
  const { stdout } = await exec(process.env.PYTHON ?? 'python3', ['-B', script, file, '--operation', slide, JSON.stringify(frame)]);
  return JSON.parse(stdout);
}

export async function pythonAssetPair(original, returned) {
  const args = ['-B', '-S', script, original, '--asset-pair', returned];
  const { stdout } = await exec(process.env.PYTHON ?? 'python3', args, { maxBuffer: 16 * 1024 * 1024 });
  return JSON.parse(stdout);
}

export async function pythonChartEdit(file, { slide, object, ...changes }) {
  const args = ['-B', script, file, '--chart-edit', slide, object, JSON.stringify(changes)];
  const { stdout } = await exec(process.env.PYTHON ?? 'python3', args);
  return JSON.parse(stdout);
}

export async function pythonChartMatrix(file) {
  const { stdout } = await exec(process.env.PYTHON ?? 'python3', ['-B', script, file, '--chart-matrix'],
    { maxBuffer: 4 * 1024 * 1024 });
  return JSON.parse(stdout);
}
