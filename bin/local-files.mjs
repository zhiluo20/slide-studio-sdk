import { constants } from 'node:fs';
import { lstat, mkdir, open, writeFile } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { unpackAsset, unpackSLD, validateAsset, validateDocument } from '../src/index.mjs';

const MiB = 1024 * 1024;
export const DOCUMENT_LIMIT = 6 * MiB;
export const ASSET_LIMIT = 2 * MiB;
export const INLINE_LIMIT = 2 * MiB;
const fileLimits = { '.sld': 8 * MiB, '.sldasset': 4 * MiB, '.html': 32 * MiB };

function checkSize(length, limit, label) {
  if (length > limit) throw new RangeError(label + ' exceeds ' + limit / MiB + ' MiB');
}

export function jsonText(value, limit, label = 'JSON output') {
  if (value === undefined) throw new TypeError('No JSON result was produced');
  const compact = JSON.stringify(value);
  checkSize(Buffer.byteLength(compact), limit, label);
  return compact;
}

export function formattedJSON(value, limit) {
  const text = JSON.stringify(value, null, 2) + '\n';
  return Buffer.byteLength(text) <= limit ? text : jsonText(value, limit);
}

export function errorText(error) {
  if (error instanceof SyntaxError) return 'Invalid JSON. Expected a UTF-8 JSON object.';
  if (error.code === 'EEXIST') return 'EEXIST: output already exists; choose a new path.';
  if (error.code === 'ENOENT') return 'ENOENT: input file or directory not found.';
  if (error.syscall) return (error.code ?? 'I/O error') + ': cannot ' + error.syscall + ' local file.';
  const issue = error.issues?.[0];
  const message = issue ? [issue.path.join('.'), issue.message].filter(Boolean).join(': ') : error.message ?? String(error);
  return message.slice(0, 2048).replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ' ');
}

async function localPath(path, extension, root, writing = false) {
  if (!path.trim() || /[\x00-\x1f\x7f]|^[a-z][\w+.-]*:\/|^[/\\]{2}|[/\\]$/i.test(path)) {
    throw new TypeError('Expected a local file path, not a URL or network path');
  }
  if (!root) return path;
  const target = resolve(root, path);
  const withinRoot = relative(root, target);
  const parts = withinRoot.split(sep);
  if (!withinRoot || isAbsolute(withinRoot) || parts.some(part => part.startsWith('.')) ||
      path.split(/[/\\]/).includes('..') || withinRoot.includes(':')) {
    throw new Error('Use a non-hidden path inside the workspace without parent traversal');
  }
  if (extname(target).toLowerCase() !== extension) throw new Error('Expected a ' + extension + ' file');
  let parent = root;
  for (const part of parts.slice(0, -1)) {
    parent = join(parent, part);
    if (writing) {
      try {
        await mkdir(parent, { mode: 0o700 });
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
    }
    if (!(await lstat(parent)).isDirectory()) throw new Error('Workspace directory must not be a symlink');
  }
  return target;
}

async function readBytes(path, extension, limit, root) {
  const source = await localPath(path, extension, root);
  if (!(await lstat(source)).isFile()) throw new Error('Expected a regular input file, not a symlink or device');
  const file = await open(source, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || (root && info.nlink !== 1)) throw new Error('Expected a regular file without hard links');
    checkSize(info.size, limit, 'Input ' + extension);
    const buffer = Buffer.alloc(info.size + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await file.read(buffer, offset, buffer.length - offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (offset !== info.size) throw new Error('Input changed size while reading');
    return buffer.subarray(0, offset);
  } finally {
    await file.close();
  }
}

async function readStdin(limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    checkSize(size, limit, 'JSON input');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function readJSON(path, limit, root) {
  const bytes = !root && path === '-' ? await readStdin(limit) : await readBytes(path, '.json', limit, root);
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

export function readArchive(path, extension, root) {
  return readBytes(path, extension, fileLimits[extension], root);
}

export async function readDocument(path, root) {
  if (extname(path).toLowerCase() === '.sld') {
    return unpackSLD(await readArchive(path, '.sld', root)).document;
  }
  return validateDocument(await readJSON(path, DOCUMENT_LIMIT, root));
}

export async function readAsset(path, root) {
  if (extname(path).toLowerCase() === '.sldasset') {
    return unpackAsset(await readArchive(path, '.sldasset', root)).asset;
  }
  return validateAsset(await readJSON(path, ASSET_LIMIT, root));
}

export function assetSummary({ kind, id, title, schemaVersion }) {
  return { kind, id, title, schemaVersion };
}

export function inspectAsset(bytes) {
  const { asset, manifest } = unpackAsset(bytes);
  return { ...assetSummary(asset), assetSHA256: manifest.assetSHA256, bytes: bytes.length };
}

export async function writeOutput(path, data, extension, root) {
  checkSize(Buffer.byteLength(data), fileLimits[extension] ?? DOCUMENT_LIMIT, 'Output ' + extension);
  const target = await localPath(path, extension, root, true);
  await writeFile(target, data, { flag: 'wx', mode: 0o600 });
}
