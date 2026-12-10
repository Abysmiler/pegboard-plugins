#!/usr/bin/env node
// Packs a built plugin folder into the ZIP that Pegboard installs: `node kit/pack.mjs <folder> [--out <folder>]`.
// The folder is checked with Pegboard's rules first (kit/rules.mjs). The ZIP is the same bytes for the same files:
// entries in name order, a fixed date, no extra fields. It is written as `<id>-<version>.zip`, the name a release
// attachment has (see README), and its SHA-256 is printed.
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { LIMITS, MANIFEST, checkFiles, checkManifest } from './rules.mjs';

/**
 * The files of a folder by their paths in the package. Links and junctions are refused rather than followed: a
 * package cannot hold them, and a folder loaded into Pegboard is not served through them either.
 */
export function collect(root) {
  const files = new Map();
  const problems = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const name = prefix + entry.name, full = path.join(dir, entry.name);
      const info = lstatSync(full);
      if (info.isSymbolicLink()) problems.push(`不能打包链接或联接点：${name}。`);
      else if (info.isDirectory()) walk(full, name + '/');
      else if (info.isFile()) files.set(name, full);
      else problems.push(`不是普通文件：${name}。`);
      if (files.size > LIMITS.entries) throw new Error(`文件太多，超过 ${LIMITS.entries} 个。请选插件构建好的文件夹，比如 dist。`);
    }
  };
  walk(root, '');
  return { files, problems };
}

/** Checks a folder as Pegboard would check its package. Returns the manifest, the files, and the problems found. */
export function check(root) {
  const { files, problems } = collect(root);
  const sizes = new Map([...files].map(([name, full]) => [name, lstatSync(full).size]));
  problems.push(...checkFiles(sizes));
  let manifest = null;
  if (files.has(MANIFEST) && sizes.get(MANIFEST) <= LIMITS.manifest) {
    const result = checkManifest(readFileSync(files.get(MANIFEST), 'utf8'));
    if (result.problem) problems.push(result.problem);
    else if (!files.has(result.manifest.entry)) problems.push(`清单写的入口页面不存在：${result.manifest.entry}。`);
    else manifest = result.manifest;
  }
  return { manifest, files, problems };
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
export function crc32(data) {
  let c = 0xffffffff;
  for (const byte of data) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A ZIP of `entries` ([path, bytes] in order): Deflate where it saves space, else Store; 1980-01-01, no extras. */
export function zip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const packed = deflateRawSync(data, { level: 9 });
    const deflate = packed.length < data.length;
    const body = deflate ? packed : data;
    const nameBytes = Buffer.from(name, 'utf8');
    const fields = (header, size) => {
      const b = Buffer.alloc(size);
      b.writeUInt32LE(header, 0);
      return b;
    };
    const local = fields(0x04034b50, 30);
    local.writeUInt16LE(20, 4); // version needed: 2.0
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt16LE(0, 10); // time 00:00
    local.writeUInt16LE(0x21, 12); // date 1980-01-01
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    const central = fields(0x02014b50, 46);
    central.writeUInt16LE(20, 4); // made by: MS-DOS, 2.0
    local.copy(central, 6, 4, 30); // version needed … name length, then extra length 0
    central.writeUInt16LE(0, 30); // extra
    central.writeUInt16LE(0, 32); // comment
    central.writeUInt16LE(0, 34); // disk
    central.writeUInt16LE(0, 36); // internal attributes
    central.writeUInt32LE(0, 38); // external attributes
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, body);
    centrals.push(central, nameBytes);
    offset += local.length + nameBytes.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

/** Checks and packs a folder. Returns `{ file, bytes, sha256, manifest }`, or throws with the problems found. */
export function pack(root, out) {
  const { manifest, files, problems } = check(root);
  if (problems.length || !manifest) throw new Error(['不能打包：', ...problems.map(p => '- ' + p)].join('\n'));
  const entries = [...files].map(([name, full]) => [name, readFileSync(full)]);
  const bytes = zip(entries);
  if (bytes.length > LIMITS.zip) throw new Error(`ZIP 有 ${bytes.length} 字节，超过了 ${LIMITS.zip} 字节。`);
  mkdirSync(out, { recursive: true });
  const file = path.join(out, `${manifest.id}-${manifest.version}.zip`);
  writeFileSync(file, bytes);
  return { file, bytes, sha256: createHash('sha256').update(bytes).digest('hex'), manifest };
}

// Run as a command, also through npm's link in node_modules/.bin: compare the real paths.
const script = process.argv[1] ? realpathSync(process.argv[1]) : '';
if (script === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--out');
  const out = at >= 0 ? args.splice(at, 2)[1] : 'out';
  if (args.length !== 1 || !out) {
    console.error('用法：node kit/pack.mjs <插件构建好的文件夹> [--out <输出文件夹>]');
    process.exit(2);
  }
  try {
    const { file, bytes, sha256, manifest } = pack(path.resolve(args[0]), path.resolve(out));
    console.log(`${manifest.name} ${manifest.version}（${manifest.id}）`);
    console.log(`${file}`);
    console.log(`${bytes.length} 字节，SHA-256 ${sha256}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
