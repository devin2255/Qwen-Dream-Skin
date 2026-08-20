import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";

export const MAX_ZIP_BYTES = 32 * 1024 * 1024;
export const MAX_ZIP_EXPANDED_BYTES = 64 * 1024 * 1024;
export const MAX_ZIP_ENTRIES = 32;

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;

function crc32(buffer) {
  return zlib.crc32(buffer) >>> 0;
}

function u16(value) {
  const buf = Buffer.alloc(2);
  buf.writeUInt16LE(value);
  return buf;
}

function u32(value) {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(value);
  return buf;
}

export function createStoreZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, body] of Object.entries(files)) {
    const data = Buffer.isBuffer(body) ? body : Buffer.from(body);
    const nameBuf = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const local = Buffer.concat([
      u32(LOCAL_SIG),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(nameBuf.length),
      u16(0),
      nameBuf,
      data,
    ]);
    const central = Buffer.concat([
      u32(CENTRAL_SIG),
      u16(20),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(nameBuf.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      nameBuf,
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const central = Buffer.concat(centrals);
  const eocd = Buffer.concat([
    u32(EOCD_SIG),
    u16(0),
    u16(0),
    u16(centrals.length),
    u16(centrals.length),
    u32(central.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...locals, central, eocd]);
}

function readU16(buf, offset) {
  return buf.readUInt16LE(offset);
}

function readU32(buf, offset) {
  return buf.readUInt32LE(offset);
}

function findEocd(buf) {
  for (let i = buf.length - 22; i >= 0; i -= 1) {
    if (readU32(buf, i) === EOCD_SIG) return i;
  }
  throw new Error("Theme ZIP is missing the central directory");
}

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

function assertSafeName(name) {
  const normalized = name.replace(/\\/g, "/");
  if (!normalized || normalized.startsWith("/") || normalized.includes(":")) {
    throw new Error("Theme ZIP contains an unsafe path");
  }
  const parts = normalized.split("/").filter(Boolean);
  if (parts.length === 0 || parts.length > 4) {
    throw new Error("Theme ZIP contains an unsafe path");
  }
  for (const part of parts) {
    if (part === "." || part === ".." || /[\u0000-\u001f<>:"|?*]/.test(part) || part.endsWith(" ") || part.endsWith(".") || RESERVED.test(part)) {
      throw new Error("Theme ZIP contains an unsafe path traversal");
    }
  }
  const base = parts[parts.length - 1].toLowerCase();
  if (/\.(zip|7z|rar|tar|tgz|gz|dreamskin)$/.test(base)) {
    throw new Error("Theme ZIP cannot contain nested archives");
  }
  return parts.join("/");
}

async function inflateEntry(method, data, size) {
  if (method === 0) {
    if (data.length !== size) throw new Error("Theme ZIP store size mismatch");
    return data;
  }
  if (method === 8) {
    return zlib.inflateRawSync(data, { maxOutputLength: MAX_ZIP_EXPANDED_BYTES });
  }
  throw new Error("Theme ZIP uses an unsupported compression method");
}

export async function extractThemeZip(archivePath, destinationRoot, identity = {}) {
  const ext = path.extname(archivePath).toLowerCase();
  if (ext !== ".zip") {
    throw new Error("Only ordinary .zip theme packages are supported");
  }
  const expectedBytes = identity.expectedBytes;
  const expectedSha256 = identity.expectedSha256;
  if (Boolean(expectedBytes != null) !== Boolean(expectedSha256)) {
    throw new Error("Expected theme ZIP bytes and SHA-256 must be supplied together");
  }
  const bytes = await fs.readFile(archivePath);
  if (bytes.length < 22) throw new Error("Theme ZIP cannot be empty");
  if (bytes.length > MAX_ZIP_BYTES) throw new Error("Theme ZIP exceeds the 32 MB archive limit");
  if (expectedBytes != null) {
    if (Number(expectedBytes) !== bytes.length) {
      throw new Error("Theme ZIP byte count does not match the approved package identity");
    }
    const sha = crypto.createHash("sha256").update(bytes).digest("hex");
    if (sha !== String(expectedSha256).toLowerCase()) {
      throw new Error("Theme ZIP SHA-256 does not match the approved package identity");
    }
  }
  const dest = path.resolve(destinationRoot);
  await fs.mkdir(dest, { recursive: true });
  const existing = await fs.readdir(dest);
  if (existing.length > 0) throw new Error("Theme ZIP extraction directory must be empty");

  const eocd = findEocd(bytes);
  const count = readU16(bytes, eocd + 10);
  if (count < 1 || count > MAX_ZIP_ENTRIES) {
    throw new Error("Theme ZIP exceeds the 32 entry limit");
  }
  let centralOffset = readU32(bytes, eocd + 16);
  let expanded = 0;
  const written = [];
  for (let i = 0; i < count; i += 1) {
    if (readU32(bytes, centralOffset) !== CENTRAL_SIG) throw new Error("Theme ZIP central directory is corrupt");
    const method = readU16(bytes, centralOffset + 10);
    const localOffset = readU32(bytes, centralOffset + 42);
    const nameLen = readU16(bytes, centralOffset + 28);
    const extraLen = readU16(bytes, centralOffset + 30);
    const commentLen = readU16(bytes, centralOffset + 32);
    const rawName = bytes.subarray(centralOffset + 46, centralOffset + 46 + nameLen).toString("utf8");
    centralOffset += 46 + nameLen + extraLen + commentLen;
    if (rawName.endsWith("/")) continue;
    const name = assertSafeName(rawName);
    if (readU32(bytes, localOffset) !== LOCAL_SIG) throw new Error("Theme ZIP local header is corrupt");
    const localNameLen = readU16(bytes, localOffset + 26);
    const localExtraLen = readU16(bytes, localOffset + 28);
    const compact = readU32(bytes, localOffset + 18);
    const full = readU32(bytes, localOffset + 22);
    expanded += full;
    if (expanded > MAX_ZIP_EXPANDED_BYTES) throw new Error("Theme ZIP exceeds the 64 MB expanded limit");
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const inflated = await inflateEntry(method, bytes.subarray(dataStart, dataStart + compact), full);
    const target = path.join(dest, ...name.split("/"));
    const relative = path.relative(dest, target);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error("Theme ZIP contains an unsafe path traversal");
    }
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, inflated);
    written.push(name);
  }
  const dir = await resolveThemeRoot(dest);
  return { dir, format: await detectFormat(dir), files: written };
}

async function resolveThemeRoot(dest) {
  try {
    await fs.access(path.join(dest, "theme.json"));
    return dest;
  } catch {
    const entries = await fs.readdir(dest, { withFileTypes: true });
    const dirs = entries.filter((entry) => entry.isDirectory());
    if (dirs.length === 1) {
      const nested = path.join(dest, dirs[0].name);
      await fs.access(path.join(nested, "theme.json"));
      return nested;
    }
    throw new Error("Theme ZIP must contain theme.json");
  }
}

async function detectFormat(dir) {
  try {
    await fs.access(path.join(dir, "manifest.json"));
    return "official";
  } catch {
    return "simple";
  }
}
