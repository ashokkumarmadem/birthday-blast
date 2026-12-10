import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { put, list, del, copy } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const LOCAL_UPLOADS_DIR = path.resolve(__dirname, "..", "uploads");
const LOCAL_INDEX_DIR = path.join(LOCAL_UPLOADS_DIR, "_index");
export const MAX_FILE_SIZE_BYTES = process.env.VERCEL
  ? Math.floor(4.4 * 1024 * 1024)
  : 50 * 1024 * 1024;

export const ALLOWED_IMAGE_MIME_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/jpg", "jpg"],
  ["image/pjpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["image/avif", "avif"],
  ["image/bmp", "bmp"],
  ["image/x-ms-bmp", "bmp"],
  ["image/svg+xml", "svg"],
  ["image/heic", "heic"],
  ["image/heif", "heif"],
  ["image/tiff", "tiff"],
  ["image/x-icon", "ico"],
  ["image/vnd.microsoft.icon", "ico"],
]);

const IMAGE_EXT_PATTERN = /\.(jpe?g|png|webp|gif|avif|bmp|svg|heic|heif|tiff?|ico)$/i;

export const ALLOWED_AUDIO_MIME_TYPES = new Map([
  ["audio/mpeg", "mp3"],
  ["audio/mp3", "mp3"],
  ["audio/wav", "wav"],
  ["audio/x-wav", "wav"],
  ["audio/wave", "wav"],
  ["audio/ogg", "ogg"],
  ["audio/mp4", "m4a"],
  ["audio/x-m4a", "m4a"],
  ["audio/aac", "aac"],
  ["audio/webm", "webm"],
]);

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function getStorageMode() {
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    return "vercel-blob";
  }
  if (process.env.VERCEL) {
    return "misconfigured";
  }
  return "local-fs";
}

function assertStorageReady() {
  const mode = getStorageMode();
  if (mode === "misconfigured") {
    throw new HttpError(
      503,
      "Vercel Blob is not configured. Connect a Blob Store in Vercel Dashboard (Storage -> Blob) to set BLOB_READ_WRITE_TOKEN."
    );
  }
  return mode;
}

export function parseUsername(raw, label = "username") {
  const cleaned = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  if (!cleaned || cleaned === "_index") {
    throw new HttpError(400, `${label} cannot be empty.`);
  }
  return cleaned;
}

export function validateImageFile(file) {
  if (!file) {
    throw new HttpError(400, "No image file provided. Send multipart/form-data with field name 'image'.");
  }
  const mime = String(file.mimetype || "").split(";")[0].trim().toLowerCase();
  let ext = ALLOWED_IMAGE_MIME_TYPES.get(mime);

  if (!ext && mime.startsWith("image/")) {
    const sub = mime.slice("image/".length).replace(/[^a-z0-9]/g, "");
    ext = sub || "png";
  }

  if (!ext && file.originalname) {
    const m = IMAGE_EXT_PATTERN.exec(file.originalname);
    if (m) ext = m[1].toLowerCase().replace("jpeg", "jpg");
  }

  if (!ext) {
    throw new HttpError(400, `Unsupported file '${file.mimetype || file.originalname}'. Please upload an image.`);
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new HttpError(413, `Image exceeds ${Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB limit.`);
  }
  return ext;
}

export function validateAudioFile(file) {
  if (!file) {
    throw new HttpError(400, "No audio file provided. Send multipart/form-data with field name 'audio'.");
  }
  const baseMime = String(file.mimetype || "").split(";")[0].trim().toLowerCase();
  const ext = ALLOWED_AUDIO_MIME_TYPES.get(baseMime);
  if (!ext) {
    throw new HttpError(
      400,
      `Unsupported audio type '${file.mimetype}'. Allowed: MP3, WAV, OGG, M4A, AAC, WebM.`
    );
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new HttpError(413, `Audio exceeds ${MAX_FILE_SIZE_BYTES / (1024 * 1024)} MB limit.`);
  }
  return ext;
}

function sanitizeBaseName(originalname, fallback = "file") {
  const base = path.basename(originalname || fallback, path.extname(originalname || ""));
  const cleaned = base
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return cleaned || fallback;
}

function parseSlotFromFilename(filename, prefixChar = "p") {
  const re = new RegExp(`^${prefixChar}(\\d+)__(\\d+)__(.+)$`);
  const match = re.exec(filename);
  if (!match) return null;
  return {
    index: Number.parseInt(match[1], 10),
    timestamp: Number.parseInt(match[2], 10),
    displayName: match[3],
  };
}

function buildStoredFilename(prefixChar, index, originalname, ext, fallback = "media") {
  const safeName = sanitizeBaseName(originalname, fallback);
  return `${prefixChar}${index}__${Date.now()}__${safeName}.${ext}`;
}

function getUserBlobPrefix(bookKey) {
  return `books/${bookKey}/`;
}

function getUserLocalDir(bookKey) {
  return path.join(LOCAL_UPLOADS_DIR, bookKey);
}

// ---------------------------------------------------------------------------
// Blob & Local helpers
// ---------------------------------------------------------------------------

async function listAllBlobsWithPrefix(prefix) {
  const all = [];
  let cursor;
  do {
    const res = await list({ prefix, cursor, limit: 1000 });
    all.push(...res.blobs);
    cursor = res.hasMore ? res.cursor : undefined;
  } while (cursor);
  return all;
}

async function readLocalJson(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === "ENOENT") return fallback;
    throw err;
  }
}

async function writeLocalJson(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf8");
}

async function readBlobJsonByPathname(pathname, existingBlobs, fallback) {
  const target = existingBlobs
    ? existingBlobs.find((b) => b.pathname === pathname)
    : (await listAllBlobsWithPrefix(pathname)).find((b) => b.pathname === pathname);
  if (!target) return fallback;
  try {
    const res = await fetch(`${target.url}?v=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return fallback;
    return await res.json();
  } catch {
    return fallback;
  }
}

async function writeBlobJson(pathname, data) {
  await put(pathname, JSON.stringify(data, null, 2), {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
  });
}

// ---------------------------------------------------------------------------
// Pointer resolution (maps either adminUsername or normalUsername -> bookKey)
// ---------------------------------------------------------------------------

async function readPointer(mode, username) {
  if (mode === "vercel-blob") {
    const pointerPath = `users/${username}.json`;
    return await readBlobJsonByPathname(pointerPath, null, null);
  }
  const pointerPath = path.join(LOCAL_INDEX_DIR, `${username}.json`);
  return await readLocalJson(pointerPath, null);
}

async function writePointer(mode, username, payload) {
  if (mode === "vercel-blob") {
    await writeBlobJson(`users/${username}.json`, payload);
  } else {
    await writeLocalJson(path.join(LOCAL_INDEX_DIR, `${username}.json`), payload);
  }
}

async function deletePointer(mode, username) {
  if (!username) return;
  if (mode === "vercel-blob") {
    const blobs = await listAllBlobsWithPrefix(`users/${username}.json`);
    const exact = blobs.filter((b) => b.pathname === `users/${username}.json`);
    if (exact.length > 0) await del(exact.map((b) => b.url));
  } else {
    await fs.unlink(path.join(LOCAL_INDEX_DIR, `${username}.json`)).catch(() => {});
  }
}

async function readBookMetadata(mode, bookKey, existingBlobs = null) {
  if (mode === "vercel-blob") {
    return await readBlobJsonByPathname(
      `${getUserBlobPrefix(bookKey)}metadata.json`,
      existingBlobs,
      { bookKey, captions: {}, audioMeta: {} }
    );
  }
  return await readLocalJson(
    path.join(getUserLocalDir(bookKey), "metadata.json"),
    { bookKey, captions: {}, audioMeta: {} }
  );
}

async function writeBookMetadata(mode, bookKey, metadata) {
  const payload = {
    ...metadata,
    bookKey,
    updatedAt: new Date().toISOString(),
  };
  if (mode === "vercel-blob") {
    await writeBlobJson(`${getUserBlobPrefix(bookKey)}metadata.json`, payload);
  } else {
    await writeLocalJson(path.join(getUserLocalDir(bookKey), "metadata.json"), payload);
  }
}

/**
 * Resolve any username (adminUsername, normalUsername, or legacy folder) to { bookKey, role, metadata }.
 */
async function resolveBookContext(rawUsername) {
  const mode = assertStorageReady();
  const username = parseUsername(rawUsername);
  const pointer = await readPointer(mode, username);

  if (pointer && pointer.bookKey) {
    const metadata = await readBookMetadata(mode, pointer.bookKey);
    return {
      mode,
      inputUsername: username,
      bookKey: pointer.bookKey,
      role: pointer.role || "user",
      metadata,
    };
  }

  // Fallback for legacy folders created directly under books/<username>/ or uploads/<username>/
  if (mode === "vercel-blob") {
    const blobs = await listAllBlobsWithPrefix(getUserBlobPrefix(username));
    if (blobs.length > 0) {
      const metadata = await readBookMetadata(mode, username, blobs);
      const role = metadata.adminUsername === username ? "admin" : "user";
      return { mode, inputUsername: username, bookKey: username, role, metadata };
    }
  } else {
    const dir = getUserLocalDir(username);
    try {
      const st = await fs.stat(dir);
      if (st.isDirectory()) {
        const metadata = await readBookMetadata(mode, username);
        const role = metadata.adminUsername === username ? "admin" : "user";
        return { mode, inputUsername: username, bookKey: username, role, metadata };
      }
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
  }

  return { mode, inputUsername: username, bookKey: null, role: null, metadata: null };
}

// ---------------------------------------------------------------------------
// User Management (Dual Username: Admin + Normal/Child)
// ---------------------------------------------------------------------------

export async function listUsers() {
  const mode = assertStorageReady();
  const folderNames = [];

  if (mode === "vercel-blob") {
    let cursor;
    do {
      const res = await list({ prefix: "books/", mode: "folded", cursor, limit: 1000 });
      for (const folder of res.folders || []) {
        const trimmed = folder.replace(/^books\//, "").replace(/\/$/, "");
        if (trimmed) folderNames.push(trimmed);
      }
      cursor = res.hasMore ? res.cursor : undefined;
    } while (cursor);
  } else {
    try {
      const entries = await fs.readdir(LOCAL_UPLOADS_DIR, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && entry.name !== "_index") {
          folderNames.push(entry.name);
        }
      }
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
  }

  folderNames.sort();

  const records = await Promise.all(
    folderNames.map(async (bookKey) => {
      if (mode === "vercel-blob") {
        const prefix = getUserBlobPrefix(bookKey);
        const blobs = await listAllBlobsWithPrefix(prefix);
        const meta = await readBookMetadata(mode, bookKey, blobs);
        const imageCount = blobs.filter((b) =>
          parseSlotFromFilename(b.pathname.slice(prefix.length), "p")
        ).length;
        const audioCount = blobs.filter((b) =>
          parseSlotFromFilename(b.pathname.slice(prefix.length), "a")
        ).length;
        return {
          bookKey,
          adminUsername: meta.adminUsername || "",
          normalUsername: meta.normalUsername || bookKey,
          name: meta.name || meta.normalUsername || bookKey,
          wishShareId: meta.wishShareId || null,
          createdAt: meta.createdAt || null,
          updatedAt: meta.updatedAt || null,
          imageCount,
          audioCount,
        };
      }

      const dir = getUserLocalDir(bookKey);
      const meta = await readBookMetadata(mode, bookKey);
      const files = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
      const imageCount = files.filter(
        (f) => f.isFile() && parseSlotFromFilename(f.name, "p")
      ).length;
      const audioCount = files.filter(
        (f) => f.isFile() && parseSlotFromFilename(f.name, "a")
      ).length;
      return {
        bookKey,
        adminUsername: meta.adminUsername || "",
        normalUsername: meta.normalUsername || bookKey,
        name: meta.name || meta.normalUsername || bookKey,
        wishShareId: meta.wishShareId || null,
        createdAt: meta.createdAt || null,
        updatedAt: meta.updatedAt || null,
        imageCount,
        audioCount,
      };
    })
  );

  return {
    users: records.map((r) => r.normalUsername),
    records,
    count: records.length,
  };
}

export async function checkUser(rawUsername) {
  const mode = assertStorageReady();
  const inputUsername = parseUsername(rawUsername);

  const matchCredentialRole = (meta, bookKey) => {
    const hasExplicitCreds = Boolean(meta?.adminUsername || meta?.normalUsername);
    if (hasExplicitCreds) {
      if (meta?.adminUsername === inputUsername) return "admin";
      if (meta?.normalUsername === inputUsername) return "user";
      return null;
    }
    return bookKey === inputUsername ? "user" : null;
  };

  let bookKey = null;
  let role = null;
  let metadata = null;

  const ctx = await resolveBookContext(inputUsername);
  if (ctx.bookKey && ctx.metadata) {
    const matched = matchCredentialRole(ctx.metadata, ctx.bookKey);
    if (matched) {
      bookKey = ctx.bookKey;
      role = matched;
      metadata = ctx.metadata;
    }
  }

  // Fallback: scan existing user records in case a pointer file is missing or stale
  if (!bookKey) {
    const { records } = await listUsers();
    const record = records.find(
      (r) =>
        r.adminUsername === inputUsername ||
        r.normalUsername === inputUsername ||
        (!r.adminUsername && !r.normalUsername && r.bookKey === inputUsername)
    );
    if (record) {
      bookKey = record.bookKey;
      metadata = await readBookMetadata(mode, bookKey);
      role = matchCredentialRole(metadata, bookKey) ||
        (record.adminUsername === inputUsername ? "admin" : "user");
      await writePointer(mode, inputUsername, { bookKey, role }).catch(() => {});
    }
  }

  if (!bookKey) {
    return {
      exists: false,
      username: inputUsername,
      storage: mode,
    };
  }

  let imageCount = 0;
  let audioCount = 0;

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const blobs = await listAllBlobsWithPrefix(prefix);
    imageCount = blobs.filter((b) => parseSlotFromFilename(b.pathname.slice(prefix.length), "p")).length;
    audioCount = blobs.filter((b) => parseSlotFromFilename(b.pathname.slice(prefix.length), "a")).length;
  } else {
    const files = await fs.readdir(getUserLocalDir(bookKey), { withFileTypes: true }).catch(() => []);
    imageCount = files.filter((f) => f.isFile() && parseSlotFromFilename(f.name, "p")).length;
    audioCount = files.filter((f) => f.isFile() && parseSlotFromFilename(f.name, "a")).length;
  }

  return {
    exists: true,
    username: inputUsername,
    role,
    bookKey,
    folder: mode === "vercel-blob" ? getUserBlobPrefix(bookKey) : `uploads/${bookKey}/`,
    storage: mode,
    user: {
      username: inputUsername,
      role,
      bookKey,
      adminUsername: metadata?.adminUsername || "",
      normalUsername: metadata?.normalUsername || bookKey,
      name: metadata?.name || metadata?.normalUsername || bookKey,
      personalize: metadata?.personalize || null,
      createdAt: metadata?.createdAt || null,
      imageCount,
      audioCount,
    },
  };
}

export async function createUser({ rawAdminUsername, rawNormalUsername, name }) {
  const mode = assertStorageReady();
  const hasAdmin = Boolean(String(rawAdminUsername || "").trim());
  const hasNormal = Boolean(String(rawNormalUsername || "").trim());

  if (!hasAdmin && !hasNormal) {
    throw new HttpError(400, "Enter at least one username.");
  }

  const adminUsername = parseUsername(
    hasAdmin ? rawAdminUsername : rawNormalUsername,
    "admin username"
  );
  const normalUsername = parseUsername(
    hasNormal ? rawNormalUsername : rawAdminUsername,
    "normal username"
  );

  // Prevent accidentally reusing a folder occupied by a renamed user
  let bookKey = normalUsername;
  const candidateMeta = await readBookMetadata(mode, bookKey);
  if (
    candidateMeta &&
    (candidateMeta.adminUsername || candidateMeta.normalUsername) &&
    candidateMeta.normalUsername !== normalUsername &&
    candidateMeta.adminUsername !== adminUsername
  ) {
    bookKey = `${normalUsername}-${Date.now().toString(36).slice(-4)}`;
  }

  const existingMeta = await readBookMetadata(mode, bookKey);
  const cleanName = String(name || "").trim().slice(0, 60) || normalUsername;
  const createdAt = existingMeta?.createdAt || new Date().toISOString();
  const wishShareId = existingMeta?.wishShareId || generateWishShareId(bookKey);

  await writeBookMetadata(mode, bookKey, {
    ...(existingMeta || {}),
    bookKey,
    adminUsername,
    normalUsername,
    name: cleanName,
    wishShareId,
    createdAt,
    captions: existingMeta?.captions || {},
    audioMeta: existingMeta?.audioMeta || {},
  });

  await writeWishSharePointer(mode, wishShareId, { bookKey, shareId: wishShareId });

  if (adminUsername === normalUsername) {
    await writePointer(mode, adminUsername, { bookKey, role: "admin" });
  } else {
    await Promise.all([
      writePointer(mode, adminUsername, { bookKey, role: "admin" }),
      writePointer(mode, normalUsername, { bookKey, role: "user" }),
    ]);
  }

  return {
    bookKey,
    folder: mode === "vercel-blob" ? getUserBlobPrefix(bookKey) : `uploads/${bookKey}/`,
    storage: mode,
    user: {
      username: adminUsername,
      role: "admin",
      bookKey,
      adminUsername,
      normalUsername,
      name: cleanName,
      wishShareId,
      createdAt,
      imageCount: 0,
      audioCount: 0,
    },
  };
}

async function resolveBookTargetContext(rawTarget) {
  const mode = assertStorageReady();
  const target = parseUsername(rawTarget);
  if (mode === "vercel-blob") {
    const blobs = await listAllBlobsWithPrefix(getUserBlobPrefix(target));
    if (blobs.length > 0) {
      const metadata = await readBookMetadata(mode, target, blobs);
      if (metadata && (metadata.bookKey === target || metadata.adminUsername || metadata.normalUsername)) {
        return { mode, inputUsername: target, bookKey: target, role: "admin", metadata };
      }
    }
  } else {
    const dir = getUserLocalDir(target);
    const st = await fs.stat(dir).catch(() => null);
    if (st?.isDirectory()) {
      const metadata = await readBookMetadata(mode, target);
      if (metadata && (metadata.bookKey === target || metadata.adminUsername || metadata.normalUsername)) {
        return { mode, inputUsername: target, bookKey: target, role: "admin", metadata };
      }
    }
  }
  return resolveBookContext(rawTarget);
}

export async function updateUser({ rawTargetUsername, rawAdminUsername, rawNormalUsername, name }) {
  const ctx = await resolveBookTargetContext(rawTargetUsername);
  if (!ctx.bookKey || !ctx.metadata) {
    throw new HttpError(404, `User '@${ctx.inputUsername}' not found.`);
  }

  const { mode, bookKey, metadata } = ctx;
  const oldAdmin = metadata.adminUsername || "";
  const oldNormal = metadata.normalUsername || bookKey;

  const nextAdmin = rawAdminUsername !== undefined
    ? parseUsername(rawAdminUsername, "admin username")
    : oldAdmin;
  const nextNormal = rawNormalUsername !== undefined
    ? parseUsername(rawNormalUsername, "normal username")
    : oldNormal;
  const nextName = name !== undefined
    ? String(name || "").trim().slice(0, 60) || nextNormal
    : metadata.name || nextNormal;

  if (!nextAdmin) {
    throw new HttpError(400, "Admin username is required.");
  }

  // Prevent assigning an admin or normal username already owned by a different book
  const { records } = await listUsers();
  const conflictingAdmin = records.find(
    (r) =>
      r.bookKey !== bookKey &&
      (r.adminUsername === nextAdmin || r.normalUsername === nextAdmin)
  );
  if (conflictingAdmin) {
    throw new HttpError(409, `Username '@${nextAdmin}' is already assigned to another book.`);
  }
  const conflictingNormal = records.find(
    (r) =>
      r.bookKey !== bookKey &&
      (r.adminUsername === nextNormal || r.normalUsername === nextNormal)
  );
  if (conflictingNormal) {
    throw new HttpError(409, `Username '@${nextNormal}' is already assigned to another book.`);
  }

  // Remove old pointers if changed
  if (oldAdmin && oldAdmin !== nextAdmin && oldAdmin !== nextNormal) {
    await deletePointer(mode, oldAdmin);
  }
  if (oldNormal && oldNormal !== nextNormal && oldNormal !== nextAdmin) {
    await deletePointer(mode, oldNormal);
  }

  await writeBookMetadata(mode, bookKey, {
    ...metadata,
    adminUsername: nextAdmin,
    normalUsername: nextNormal,
    name: nextName,
  });

  if (nextAdmin === nextNormal) {
    await writePointer(mode, nextAdmin, { bookKey, role: "admin" });
  } else {
    await Promise.all([
      writePointer(mode, nextAdmin, { bookKey, role: "admin" }),
      writePointer(mode, nextNormal, { bookKey, role: "user" }),
    ]);
  }

  return {
    bookKey,
    user: {
      bookKey,
      adminUsername: nextAdmin,
      normalUsername: nextNormal,
      name: nextName,
      createdAt: metadata.createdAt || null,
    },
  };
}

export async function deleteUser(rawTargetUsername) {
  const ctx = await resolveBookTargetContext(rawTargetUsername);
  if (!ctx.bookKey) {
    throw new HttpError(404, `User '@${ctx.inputUsername}' not found.`);
  }

  const { mode, bookKey, metadata } = ctx;
  const oldAdmin = metadata?.adminUsername;
  const oldNormal = metadata?.normalUsername || bookKey;

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const blobs = await listAllBlobsWithPrefix(prefix);
    if (blobs.length > 0) {
      await del(blobs.map((b) => b.url));
    }
  } else {
    await fs.rm(getUserLocalDir(bookKey), { recursive: true, force: true });
  }

  await Promise.all([
    deletePointer(mode, oldAdmin),
    deletePointer(mode, oldNormal),
    deletePointer(mode, ctx.inputUsername),
    metadata?.wishShareId ? deleteWishSharePointer(mode, metadata.wishShareId) : Promise.resolve(),
  ]);

  return {
    deleted: true,
    bookKey,
    adminUsername: oldAdmin || "",
    normalUsername: oldNormal,
  };
}

// ---------------------------------------------------------------------------
// Image Operations (scoped to resolved bookKey folder)
// ---------------------------------------------------------------------------

export async function listUserImages(rawUsername, baseUrl = "") {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const blobs = await listAllBlobsWithPrefix(prefix);
    const metadata = await readBookMetadata(mode, bookKey, blobs);
    const captions = metadata.captions || {};

    const images = blobs
      .map((b) => {
        const filename = b.pathname.slice(prefix.length);
        const parsed = parseSlotFromFilename(filename, "p");
        if (!parsed) return null;
        return {
          index: parsed.index,
          filename,
          pathname: b.pathname,
          url: b.url,
          downloadUrl: b.downloadUrl,
          caption: captions[String(parsed.index)] ?? "",
          size: b.size,
          uploadedAt: b.uploadedAt,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.index - b.index || a.filename.localeCompare(b.filename));

    return {
      username: ctx.inputUsername,
      bookKey,
      folder: prefix,
      storage: mode,
      pageCount: metadata.bookPageCount ?? null,
      showText: metadata.bookShowText !== false,
      images,
    };
  }

  const userDir = getUserLocalDir(bookKey);
  const metadata = await readBookMetadata(mode, bookKey);
  const captions = metadata.captions || {};
  const files = await fs.readdir(userDir, { withFileTypes: true }).catch(() => []);

  const images = [];
  for (const entry of files) {
    if (!entry.isFile()) continue;
    const parsed = parseSlotFromFilename(entry.name, "p");
    if (!parsed) continue;
    const stat = await fs.stat(path.join(userDir, entry.name));
    const relativeUrl = `/uploads/${bookKey}/${encodeURIComponent(entry.name)}`;
    images.push({
      index: parsed.index,
      filename: entry.name,
      pathname: `uploads/${bookKey}/${entry.name}`,
      url: baseUrl ? `${baseUrl}${relativeUrl}` : relativeUrl,
      caption: captions[String(parsed.index)] ?? "",
      size: stat.size,
      uploadedAt: stat.mtime.toISOString(),
    });
  }

  images.sort((a, b) => a.index - b.index || a.filename.localeCompare(b.filename));

  return {
    username: ctx.inputUsername,
    bookKey,
    folder: `uploads/${bookKey}/`,
    storage: mode,
    pageCount: metadata.bookPageCount ?? null,
    showText: metadata.bookShowText !== false,
    images,
  };
}

export async function saveUserImage({ rawUsername, file, indexInput, captionInput, baseUrl = "" }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const ext = validateImageFile(file);

  const existing = await listUserImages(bookKey, baseUrl);
  let targetIndex;
  if (indexInput !== undefined && indexInput !== null && indexInput !== "") {
    const parsedIdx = Number.parseInt(indexInput, 10);
    if (!Number.isInteger(parsedIdx) || parsedIdx < 0 || parsedIdx > 200) {
      throw new HttpError(400, "Invalid page index. Must be an integer between 0 and 200.");
    }
    targetIndex = parsedIdx;
  } else {
    const maxIdx = existing.images.reduce((max, img) => Math.max(max, img.index), -1);
    targetIndex = maxIdx + 1;
  }

  const filename = buildStoredFilename("p", targetIndex, file.originalname, ext, "photo");
  const previousForSlot = existing.images.filter((img) => img.index === targetIndex);

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const pathname = `${prefix}${filename}`;

    const uploaded = await put(pathname, file.buffer, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: file.mimetype,
    });

    if (previousForSlot.length > 0) {
      await del(previousForSlot.map((img) => img.url));
    }

    const blobs = await listAllBlobsWithPrefix(prefix);
    const metadata = await readBookMetadata(mode, bookKey, blobs);
    const captions = { ...(metadata.captions || {}) };
    if (typeof captionInput === "string") {
      captions[String(targetIndex)] = captionInput.trim().slice(0, 240);
    }
    await writeBookMetadata(mode, bookKey, { ...metadata, captions });

    return {
      username: ctx.inputUsername,
      bookKey,
      folder: prefix,
      storage: mode,
      image: {
        index: targetIndex,
        filename,
        pathname: uploaded.pathname,
        url: uploaded.url,
        downloadUrl: uploaded.downloadUrl,
        caption: captions[String(targetIndex)] ?? "",
        contentType: uploaded.contentType,
        size: file.size,
        uploadedAt: new Date().toISOString(),
      },
    };
  }

  const userDir = getUserLocalDir(bookKey);
  await fs.mkdir(userDir, { recursive: true });
  await fs.writeFile(path.join(userDir, filename), file.buffer);

  for (const prev of previousForSlot) {
    await fs.unlink(path.join(userDir, prev.filename)).catch(() => {});
  }

  const metadata = await readBookMetadata(mode, bookKey);
  const captions = { ...(metadata.captions || {}) };
  if (typeof captionInput === "string") {
    captions[String(targetIndex)] = captionInput.trim().slice(0, 240);
  }
  await writeBookMetadata(mode, bookKey, { ...metadata, captions });

  const relativeUrl = `/uploads/${bookKey}/${encodeURIComponent(filename)}`;
  return {
    username: ctx.inputUsername,
    bookKey,
    folder: `uploads/${bookKey}/`,
    storage: mode,
    image: {
      index: targetIndex,
      filename,
      pathname: `uploads/${bookKey}/${filename}`,
      url: baseUrl ? `${baseUrl}${relativeUrl}` : relativeUrl,
      caption: captions[String(targetIndex)] ?? "",
      contentType: file.mimetype,
      size: file.size,
      uploadedAt: new Date().toISOString(),
    },
  };
}

export async function updateUserImageCaption({ rawUsername, indexInput, caption }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const index = Number.parseInt(indexInput, 10);
  if (!Number.isInteger(index) || index < 0 || index > 200) {
    throw new HttpError(400, "Invalid page index.");
  }

  const cleanCaption = String(caption ?? "").trim().slice(0, 240);
  const metadata = await readBookMetadata(mode, bookKey);
  const captions = { ...(metadata.captions || {}), [String(index)]: cleanCaption };
  await writeBookMetadata(mode, bookKey, { ...metadata, captions });
  return { username: ctx.inputUsername, bookKey, index, caption: cleanCaption };
}

export async function deleteUserImage({ rawUsername, indexInput }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const index = Number.parseInt(indexInput, 10);
  if (!Number.isInteger(index) || index < 0 || index > 200) {
    throw new HttpError(400, "Invalid page index.");
  }

  const existing = await listUserImages(bookKey);
  const matches = existing.images.filter((img) => img.index === index);
  if (matches.length === 0) {
    throw new HttpError(404, `No stored image found at page index ${index}.`);
  }

  if (mode === "vercel-blob") {
    await del(matches.map((m) => m.url));
  } else {
    const userDir = getUserLocalDir(bookKey);
    for (const m of matches) {
      await fs.unlink(path.join(userDir, m.filename)).catch(() => {});
    }
  }

  const metadata = await readBookMetadata(mode, bookKey);
  const captions = { ...(metadata.captions || {}) };
  delete captions[String(index)];
  await writeBookMetadata(mode, bookKey, { ...metadata, captions });

  return { username: ctx.inputUsername, bookKey, deletedIndex: index, deletedCount: matches.length };
}

// ---------------------------------------------------------------------------
// Audio Operations (scoped to resolved bookKey folder)
// ---------------------------------------------------------------------------

export async function listUserAudio(rawUsername, baseUrl = "") {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const blobs = await listAllBlobsWithPrefix(prefix);
    const metadata = await readBookMetadata(mode, bookKey, blobs);
    const audioMeta = metadata.audioMeta || {};

    const audio = blobs
      .map((b) => {
        const filename = b.pathname.slice(prefix.length);
        const parsed = parseSlotFromFilename(filename, "a");
        if (!parsed) return null;
        return {
          index: parsed.index,
          filename,
          pathname: b.pathname,
          url: b.url,
          downloadUrl: b.downloadUrl,
          title: audioMeta[String(parsed.index)]?.title || parsed.displayName,
          size: b.size,
          uploadedAt: b.uploadedAt,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.index - b.index || a.filename.localeCompare(b.filename));

    return {
      username: ctx.inputUsername,
      bookKey,
      folder: prefix,
      storage: mode,
      audio,
    };
  }

  const userDir = getUserLocalDir(bookKey);
  const metadata = await readBookMetadata(mode, bookKey);
  const audioMeta = metadata.audioMeta || {};
  const files = await fs.readdir(userDir, { withFileTypes: true }).catch(() => []);

  const audio = [];
  for (const entry of files) {
    if (!entry.isFile()) continue;
    const parsed = parseSlotFromFilename(entry.name, "a");
    if (!parsed) continue;
    const stat = await fs.stat(path.join(userDir, entry.name));
    const relativeUrl = `/uploads/${bookKey}/${encodeURIComponent(entry.name)}`;
    audio.push({
      index: parsed.index,
      filename: entry.name,
      pathname: `uploads/${bookKey}/${entry.name}`,
      url: baseUrl ? `${baseUrl}${relativeUrl}` : relativeUrl,
      title: audioMeta[String(parsed.index)]?.title || parsed.displayName,
      size: stat.size,
      uploadedAt: stat.mtime.toISOString(),
    });
  }

  audio.sort((a, b) => a.index - b.index || a.filename.localeCompare(b.filename));

  return {
    username: ctx.inputUsername,
    bookKey,
    folder: `uploads/${bookKey}/`,
    storage: mode,
    audio,
  };
}

export async function saveUserAudio({ rawUsername, file, indexInput = 0, titleInput, baseUrl = "" }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const ext = validateAudioFile(file);

  const existing = await listUserAudio(bookKey, baseUrl);
  let targetIndex = 0;
  if (indexInput !== undefined && indexInput !== null && indexInput !== "") {
    const parsedIdx = Number.parseInt(indexInput, 10);
    if (!Number.isInteger(parsedIdx) || parsedIdx < 0 || parsedIdx > 50) {
      throw new HttpError(400, "Invalid audio index. Must be an integer between 0 and 50.");
    }
    targetIndex = parsedIdx;
  }

  const filename = buildStoredFilename("a", targetIndex, file.originalname, ext, "audio");
  const previousForSlot = existing.audio.filter((a) => a.index === targetIndex);
  const cleanTitle = String(titleInput || file.originalname || "Background Audio")
    .trim()
    .slice(0, 120);

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const pathname = `${prefix}${filename}`;

    const uploaded = await put(pathname, file.buffer, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: file.mimetype,
    });

    if (previousForSlot.length > 0) {
      await del(previousForSlot.map((a) => a.url));
    }

    const blobs = await listAllBlobsWithPrefix(prefix);
    const metadata = await readBookMetadata(mode, bookKey, blobs);
    const audioMeta = {
      ...(metadata.audioMeta || {}),
      [String(targetIndex)]: { title: cleanTitle },
    };
    await writeBookMetadata(mode, bookKey, { ...metadata, audioMeta });

    return {
      username: ctx.inputUsername,
      bookKey,
      folder: prefix,
      storage: mode,
      audio: {
        index: targetIndex,
        filename,
        pathname: uploaded.pathname,
        url: uploaded.url,
        downloadUrl: uploaded.downloadUrl,
        title: cleanTitle,
        contentType: uploaded.contentType,
        size: file.size,
        uploadedAt: new Date().toISOString(),
      },
    };
  }

  const userDir = getUserLocalDir(bookKey);
  await fs.mkdir(userDir, { recursive: true });
  await fs.writeFile(path.join(userDir, filename), file.buffer);

  for (const prev of previousForSlot) {
    await fs.unlink(path.join(userDir, prev.filename)).catch(() => {});
  }

  const metadata = await readBookMetadata(mode, bookKey);
  const audioMeta = {
    ...(metadata.audioMeta || {}),
    [String(targetIndex)]: { title: cleanTitle },
  };
  await writeBookMetadata(mode, bookKey, { ...metadata, audioMeta });

  const relativeUrl = `/uploads/${bookKey}/${encodeURIComponent(filename)}`;
  return {
    username: ctx.inputUsername,
    bookKey,
    folder: `uploads/${bookKey}/`,
    storage: mode,
    audio: {
      index: targetIndex,
      filename,
      pathname: `uploads/${bookKey}/${filename}`,
      url: baseUrl ? `${baseUrl}${relativeUrl}` : relativeUrl,
      title: cleanTitle,
      contentType: file.mimetype,
      size: file.size,
      uploadedAt: new Date().toISOString(),
    },
  };
}

export async function deleteUserAudio({ rawUsername, indexInput = 0 }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const index = Number.parseInt(indexInput, 10);
  if (!Number.isInteger(index) || index < 0 || index > 50) {
    throw new HttpError(400, "Invalid audio index.");
  }

  const existing = await listUserAudio(bookKey);
  const matches = existing.audio.filter((a) => a.index === index);
  if (matches.length === 0) {
    throw new HttpError(404, `No stored audio found at index ${index}.`);
  }

  if (mode === "vercel-blob") {
    await del(matches.map((m) => m.url));
  } else {
    const userDir = getUserLocalDir(bookKey);
    for (const m of matches) {
      await fs.unlink(path.join(userDir, m.filename)).catch(() => {});
    }
  }

  const metadata = await readBookMetadata(mode, bookKey);
  const audioMeta = { ...(metadata.audioMeta || {}) };
  delete audioMeta[String(index)];
  await writeBookMetadata(mode, bookKey, { ...metadata, audioMeta });

  return { username: ctx.inputUsername, bookKey, deletedIndex: index, deletedCount: matches.length };
}

// ---------------------------------------------------------------------------
// Personalize Form Data (stored inside book metadata.json)
// ---------------------------------------------------------------------------

function normalizePersonalizePayload(data = {}) {
  const clean = {};

  if (typeof data.name === "string") {
    const trimmed = data.name.trim().slice(0, 80);
    if (trimmed) clean.name = trimmed;
  }

  if (data.birthDate === null || data.birthDate === "") {
    clean.birthDate = "";
  } else if (typeof data.birthDate === "string") {
    const trimmed = data.birthDate.trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      clean.birthDate = trimmed;
    }
  }

  if (data.age === null || data.age === "") {
    clean.age = null;
  } else if (data.age !== undefined) {
    const parsed = Number.parseInt(data.age, 10);
    clean.age = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  if (typeof data.from === "string") {
    const trimmed = data.from.trim().slice(0, 80);
    if (trimmed) clean.from = trimmed;
  }

  if (Array.isArray(data.wishes)) {
    const list = data.wishes
      .map((w) => String(w || "").trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 20);
    if (list.length > 0) clean.wishes = list;
  }

  if (data.prize && typeof data.prize === "object") {
    clean.prize = {
      title: String(data.prize.title || "").trim().slice(0, 140),
      text: String(data.prize.text || "").trim().slice(0, 300),
    };
  }

  if (Array.isArray(data.letter)) {
    const paragraphs = data.letter
      .map((p) => String(p || "").trim().slice(0, 1000))
      .filter(Boolean)
      .slice(0, 20);
    if (paragraphs.length > 0) clean.letter = paragraphs;
  }

  if (typeof data.showGallery === "boolean") {
    clean.showGallery = data.showGallery;
  }

  if (typeof data.showSpecialNote === "boolean") {
    clean.showSpecialNote = data.showSpecialNote;
  }

  if (data.specialNote && typeof data.specialNote === "object") {
    clean.specialNote = {
      title: String(data.specialNote.title || "").trim().slice(0, 140),
      message: String(data.specialNote.message || "").trim().slice(0, 2000),
    };
  }

  if (typeof data.showVideo === "boolean") {
    clean.showVideo = data.showVideo;
  }

  if (typeof data.videoTitle === "string") {
    clean.videoTitle = data.videoTitle.trim().slice(0, 140);
  }

  return clean;
}

export async function getUserPersonalize(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const metadata = ctx.metadata || (await readBookMetadata(mode, bookKey));

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: mode,
    name: metadata?.name || metadata?.normalUsername || bookKey,
    personalize: metadata?.personalize || null,
  };
}

export async function saveUserPersonalize({ rawUsername, data }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const metadata = ctx.metadata || (await readBookMetadata(mode, bookKey));
  const clean = normalizePersonalizePayload(data);

  const mergedPersonalize = {
    ...(metadata?.personalize || {}),
    ...clean,
  };

  const nextName = clean.name || metadata?.name || metadata?.normalUsername || bookKey;

  await writeBookMetadata(mode, bookKey, {
    ...(metadata || {}),
    bookKey,
    name: nextName,
    personalize: mergedPersonalize,
  });

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: mode,
    name: nextName,
    personalize: mergedPersonalize,
  };
}

// ---------------------------------------------------------------------------
// Book Settings (pageCount) & Arrow Heart Hit Media (image + audio)
// ---------------------------------------------------------------------------

export async function saveBookSettings({ rawUsername, pageCount, showText }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const metadata = ctx.metadata || (await readBookMetadata(mode, bookKey));

  const nextMeta = {
    ...(metadata || {}),
    bookKey,
  };

  let resolvedPageCount = metadata?.bookPageCount ?? 18;
  if (pageCount !== undefined && pageCount !== null) {
    const parsed = Number.parseInt(pageCount, 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 50) {
      throw new HttpError(400, "Page count must be between 1 and 50.");
    }
    nextMeta.bookPageCount = parsed;
    resolvedPageCount = parsed;
  }

  if (typeof showText === "boolean") {
    nextMeta.bookShowText = showText;
  }

  await writeBookMetadata(mode, bookKey, nextMeta);

  return {
    username: ctx.inputUsername,
    bookKey,
    pageCount: resolvedPageCount,
    showText: nextMeta.bookShowText !== false,
  };
}

function resolveMediaUrl(mode, bookKey, filename, storedUrl, baseUrl = "") {
  if (!filename && !storedUrl) return null;
  if (mode === "vercel-blob") return storedUrl || null;
  const rel = `/uploads/${bookKey}/${encodeURIComponent(filename)}`;
  return baseUrl ? `${baseUrl}${rel}` : rel;
}

export async function getArrowMedia(rawUsername, baseUrl = "") {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;

  let blobs = null;
  if (mode === "vercel-blob") {
    blobs = await listAllBlobsWithPrefix(getUserBlobPrefix(bookKey));
  }
  const metadata = await readBookMetadata(mode, bookKey, blobs);
  const arrow = metadata?.arrowMedia || {};

  let imageUrl = null;
  let audioUrl = null;
  if (mode === "vercel-blob" && blobs) {
    const prefix = getUserBlobPrefix(bookKey);
    const imgBlob = blobs.find((b) => b.pathname.slice(prefix.length).startsWith("arrow-img__"));
    const audBlob = blobs.find((b) => b.pathname.slice(prefix.length).startsWith("arrow-aud__"));
    imageUrl = imgBlob ? imgBlob.url : arrow.imageUrl || null;
    audioUrl = audBlob ? audBlob.url : arrow.audioUrl || null;
  } else {
    const files = await fs.readdir(getUserLocalDir(bookKey), { withFileTypes: true }).catch(() => []);
    const imgFile = files.find((f) => f.isFile() && f.name.startsWith("arrow-img__"));
    const audFile = files.find((f) => f.isFile() && f.name.startsWith("arrow-aud__"));
    imageUrl = imgFile ? resolveMediaUrl(mode, bookKey, imgFile.name, null, baseUrl) : null;
    audioUrl = audFile ? resolveMediaUrl(mode, bookKey, audFile.name, null, baseUrl) : null;
  }

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: mode,
    imageUrl,
    audioUrl,
    audioTitle: arrow.audioTitle || null,
  };
}

export async function saveArrowImage({ rawUsername, file, baseUrl = "" }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const ext = validateImageFile(file);

  const safeName = sanitizeBaseName(file.originalname, "heart");
  const filename = `arrow-img__${Date.now()}__${safeName}.${ext}`;

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const existingBlobs = await listAllBlobsWithPrefix(prefix);
    const prev = existingBlobs.filter((b) =>
      b.pathname.slice(prefix.length).startsWith("arrow-img__")
    );
    const uploaded = await put(`${prefix}${filename}`, file.buffer, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: file.mimetype,
    });
    if (prev.length > 0) {
      await del(prev.map((b) => b.url));
    }
    const metadata = await readBookMetadata(mode, bookKey, existingBlobs);
    await writeBookMetadata(mode, bookKey, {
      ...(metadata || {}),
      bookKey,
      arrowMedia: {
        ...(metadata?.arrowMedia || {}),
        imageFilename: filename,
        imageUrl: uploaded.url,
      },
    });
    return { username: ctx.inputUsername, bookKey, imageUrl: uploaded.url };
  }

  const userDir = getUserLocalDir(bookKey);
  await fs.mkdir(userDir, { recursive: true });
  const files = await fs.readdir(userDir, { withFileTypes: true }).catch(() => []);
  for (const f of files) {
    if (f.isFile() && f.name.startsWith("arrow-img__")) {
      await fs.unlink(path.join(userDir, f.name)).catch(() => {});
    }
  }
  await fs.writeFile(path.join(userDir, filename), file.buffer);
  const imageUrl = resolveMediaUrl(mode, bookKey, filename, null, baseUrl);
  const metadata = await readBookMetadata(mode, bookKey);
  await writeBookMetadata(mode, bookKey, {
    ...(metadata || {}),
    bookKey,
    arrowMedia: {
      ...(metadata?.arrowMedia || {}),
      imageFilename: filename,
      imageUrl: `/uploads/${bookKey}/${encodeURIComponent(filename)}`,
    },
  });
  return { username: ctx.inputUsername, bookKey, imageUrl };
}

export async function deleteArrowImage(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const blobs = await listAllBlobsWithPrefix(prefix);
    const prev = blobs.filter((b) => b.pathname.slice(prefix.length).startsWith("arrow-img__"));
    if (prev.length > 0) await del(prev.map((b) => b.url));
  } else {
    const userDir = getUserLocalDir(bookKey);
    const files = await fs.readdir(userDir, { withFileTypes: true }).catch(() => []);
    for (const f of files) {
      if (f.isFile() && f.name.startsWith("arrow-img__")) {
        await fs.unlink(path.join(userDir, f.name)).catch(() => {});
      }
    }
  }

  const metadata = await readBookMetadata(mode, bookKey);
  const arrowMedia = { ...(metadata?.arrowMedia || {}) };
  delete arrowMedia.imageFilename;
  delete arrowMedia.imageUrl;
  await writeBookMetadata(mode, bookKey, { ...(metadata || {}), bookKey, arrowMedia });
  return { username: ctx.inputUsername, bookKey, deleted: true };
}

// ---------------------------------------------------------------------------
// "You Are My Little Hearts" Screen Media (multiple heart images + song)
// ---------------------------------------------------------------------------

function parseHeartImageFilename(filename) {
  const match = /^hearts-img__(\d+)__(\d+)__(.+)$/.exec(filename);
  if (!match) return null;
  return {
    index: Number.parseInt(match[1], 10),
    timestamp: Number.parseInt(match[2], 10),
    displayName: match[3],
  };
}

export async function getHeartsMedia(rawUsername, baseUrl = "") {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;

  let blobs = null;
  if (mode === "vercel-blob") {
    blobs = await listAllBlobsWithPrefix(getUserBlobPrefix(bookKey));
  }
  const metadata = await readBookMetadata(mode, bookKey, blobs);
  const heartsMeta = metadata?.heartsMedia || {};
  const captions = heartsMeta.captions || {};

  let images = [];
  let audioUrl = null;

  if (mode === "vercel-blob" && blobs) {
    const prefix = getUserBlobPrefix(bookKey);
    images = blobs
      .map((b) => {
        const filename = b.pathname.slice(prefix.length);
        const parsed = parseHeartImageFilename(filename);
        if (!parsed) return null;
        return {
          index: parsed.index,
          filename,
          url: b.url,
          caption: captions[String(parsed.index)] || "",
          uploadedAt: b.uploadedAt,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.index - b.index || a.filename.localeCompare(b.filename));

    const audBlob = blobs.find((b) => b.pathname.slice(prefix.length).startsWith("hearts-aud__"));
    audioUrl = audBlob ? audBlob.url : heartsMeta.audioUrl || null;
  } else {
    const files = await fs.readdir(getUserLocalDir(bookKey), { withFileTypes: true }).catch(() => []);
    for (const f of files) {
      if (!f.isFile()) continue;
      const parsed = parseHeartImageFilename(f.name);
      if (parsed) {
        images.push({
          index: parsed.index,
          filename: f.name,
          url: resolveMediaUrl(mode, bookKey, f.name, null, baseUrl),
          caption: captions[String(parsed.index)] || "",
        });
      }
    }
    images.sort((a, b) => a.index - b.index || a.filename.localeCompare(b.filename));

    const audFile = files.find((f) => f.isFile() && f.name.startsWith("hearts-aud__"));
    audioUrl = audFile ? resolveMediaUrl(mode, bookKey, audFile.name, null, baseUrl) : null;
  }

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: mode,
    images,
    audioUrl,
    audioTitle: heartsMeta.audioTitle || null,
  };
}

export async function saveHeartsImage({ rawUsername, file, indexInput, captionInput, baseUrl = "" }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const ext = validateImageFile(file);

  const existing = await getHeartsMedia(bookKey, baseUrl);
  let targetIndex;
  if (indexInput !== undefined && indexInput !== null && indexInput !== "") {
    const parsedIdx = Number.parseInt(indexInput, 10);
    if (!Number.isInteger(parsedIdx) || parsedIdx < 0 || parsedIdx > 30) {
      throw new HttpError(400, "Invalid heart image index.");
    }
    targetIndex = parsedIdx;
  } else {
    const maxIdx = existing.images.reduce((m, img) => Math.max(m, img.index), -1);
    targetIndex = maxIdx + 1;
  }

  const safeName = sanitizeBaseName(file.originalname, "little-heart");
  const filename = `hearts-img__${targetIndex}__${Date.now()}__${safeName}.${ext}`;
  const prevMatches = existing.images.filter((img) => img.index === targetIndex);

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const uploaded = await put(`${prefix}${filename}`, file.buffer, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: file.mimetype,
    });
    if (prevMatches.length > 0) {
      await del(prevMatches.map((m) => m.url));
    }
    const blobs = await listAllBlobsWithPrefix(prefix);
    const metadata = await readBookMetadata(mode, bookKey, blobs);
    const heartsMeta = metadata?.heartsMedia || {};
    const captions = { ...(heartsMeta.captions || {}) };
    if (typeof captionInput === "string") {
      captions[String(targetIndex)] = captionInput.trim().slice(0, 120);
    }
    await writeBookMetadata(mode, bookKey, {
      ...(metadata || {}),
      bookKey,
      heartsMedia: { ...heartsMeta, captions },
    });
    return {
      username: ctx.inputUsername,
      bookKey,
      image: {
        index: targetIndex,
        filename,
        url: uploaded.url,
        caption: captions[String(targetIndex)] || "",
      },
    };
  }

  const userDir = getUserLocalDir(bookKey);
  await fs.mkdir(userDir, { recursive: true });
  for (const prev of prevMatches) {
    await fs.unlink(path.join(userDir, prev.filename)).catch(() => {});
  }
  await fs.writeFile(path.join(userDir, filename), file.buffer);
  const url = resolveMediaUrl(mode, bookKey, filename, null, baseUrl);

  const metadata = await readBookMetadata(mode, bookKey);
  const heartsMeta = metadata?.heartsMedia || {};
  const captions = { ...(heartsMeta.captions || {}) };
  if (typeof captionInput === "string") {
    captions[String(targetIndex)] = captionInput.trim().slice(0, 120);
  }
  await writeBookMetadata(mode, bookKey, {
    ...(metadata || {}),
    bookKey,
    heartsMedia: { ...heartsMeta, captions },
  });

  return {
    username: ctx.inputUsername,
    bookKey,
    image: {
      index: targetIndex,
      filename,
      url,
      caption: captions[String(targetIndex)] || "",
    },
  };
}

export async function deleteHeartsImage({ rawUsername, indexInput }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const index = Number.parseInt(indexInput, 10);
  if (!Number.isInteger(index) || index < 0 || index > 30) {
    throw new HttpError(400, "Invalid heart image index.");
  }

  const existing = await getHeartsMedia(bookKey);
  const matches = existing.images.filter((img) => img.index === index);
  if (matches.length === 0) {
    throw new HttpError(404, `No little heart image found at index ${index}.`);
  }

  if (mode === "vercel-blob") {
    await del(matches.map((m) => m.url));
  } else {
    const userDir = getUserLocalDir(bookKey);
    for (const m of matches) {
      await fs.unlink(path.join(userDir, m.filename)).catch(() => {});
    }
  }

  const metadata = await readBookMetadata(mode, bookKey);
  const heartsMeta = metadata?.heartsMedia || {};
  const captions = { ...(heartsMeta.captions || {}) };
  delete captions[String(index)];
  await writeBookMetadata(mode, bookKey, {
    ...(metadata || {}),
    bookKey,
    heartsMedia: { ...heartsMeta, captions },
  });

  return { username: ctx.inputUsername, bookKey, deletedIndex: index };
}

export async function saveHeartsAudio({ rawUsername, file, titleInput, baseUrl = "" }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const ext = validateAudioFile(file);

  const safeName = sanitizeBaseName(file.originalname, "hearts-song");
  const filename = `hearts-aud__${Date.now()}__${safeName}.${ext}`;
  const cleanTitle = String(titleInput || file.originalname || "Little Hearts Song")
    .trim()
    .slice(0, 120);

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const existingBlobs = await listAllBlobsWithPrefix(prefix);
    const prev = existingBlobs.filter((b) =>
      b.pathname.slice(prefix.length).startsWith("hearts-aud__")
    );
    const uploaded = await put(`${prefix}${filename}`, file.buffer, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: file.mimetype,
    });
    if (prev.length > 0) await del(prev.map((b) => b.url));
    const metadata = await readBookMetadata(mode, bookKey, existingBlobs);
    await writeBookMetadata(mode, bookKey, {
      ...(metadata || {}),
      bookKey,
      heartsMedia: {
        ...(metadata?.heartsMedia || {}),
        audioFilename: filename,
        audioUrl: uploaded.url,
        audioTitle: cleanTitle,
      },
    });
    return { username: ctx.inputUsername, bookKey, audioUrl: uploaded.url, audioTitle: cleanTitle };
  }

  const userDir = getUserLocalDir(bookKey);
  await fs.mkdir(userDir, { recursive: true });
  const files = await fs.readdir(userDir, { withFileTypes: true }).catch(() => []);
  for (const f of files) {
    if (f.isFile() && f.name.startsWith("hearts-aud__")) {
      await fs.unlink(path.join(userDir, f.name)).catch(() => {});
    }
  }
  await fs.writeFile(path.join(userDir, filename), file.buffer);
  const audioUrl = resolveMediaUrl(mode, bookKey, filename, null, baseUrl);
  const metadata = await readBookMetadata(mode, bookKey);
  await writeBookMetadata(mode, bookKey, {
    ...(metadata || {}),
    bookKey,
    heartsMedia: {
      ...(metadata?.heartsMedia || {}),
      audioFilename: filename,
      audioUrl: `/uploads/${bookKey}/${encodeURIComponent(filename)}`,
      audioTitle: cleanTitle,
    },
  });
  return { username: ctx.inputUsername, bookKey, audioUrl, audioTitle: cleanTitle };
}

export async function deleteHeartsAudio(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const blobs = await listAllBlobsWithPrefix(prefix);
    const prev = blobs.filter((b) => b.pathname.slice(prefix.length).startsWith("hearts-aud__"));
    if (prev.length > 0) await del(prev.map((b) => b.url));
  } else {
    const userDir = getUserLocalDir(bookKey);
    const files = await fs.readdir(userDir, { withFileTypes: true }).catch(() => []);
    for (const f of files) {
      if (f.isFile() && f.name.startsWith("hearts-aud__")) {
        await fs.unlink(path.join(userDir, f.name)).catch(() => {});
      }
    }
  }

  const metadata = await readBookMetadata(mode, bookKey);
  const heartsMedia = { ...(metadata?.heartsMedia || {}) };
  delete heartsMedia.audioFilename;
  delete heartsMedia.audioUrl;
  delete heartsMedia.audioTitle;
  await writeBookMetadata(mode, bookKey, { ...(metadata || {}), bookKey, heartsMedia });
  return { username: ctx.inputUsername, bookKey, deleted: true };
}

// ---------------------------------------------------------------------------
// Gallery (before Finale) & Special Note (after Finale) Media
// ---------------------------------------------------------------------------

function parseIndexedSectionFilename(filename, prefix) {
  const re = new RegExp(`^${prefix}(\\d+)__(\\d+)__(.+)$`);
  const match = re.exec(filename);
  if (!match) return null;
  return {
    index: Number.parseInt(match[1], 10),
    timestamp: Number.parseInt(match[2], 10),
    displayName: match[3],
  };
}

async function saveSectionAudio({ rawUsername, file, titleInput, filePrefix, metaKey, defaultTitle, baseUrl = "" }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const ext = validateAudioFile(file);

  const safeName = sanitizeBaseName(file.originalname, "audio");
  const filename = `${filePrefix}${Date.now()}__${safeName}.${ext}`;
  const cleanTitle = String(titleInput || file.originalname || defaultTitle)
    .trim()
    .slice(0, 120);

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const existingBlobs = await listAllBlobsWithPrefix(prefix);
    const prev = existingBlobs.filter((b) =>
      b.pathname.slice(prefix.length).startsWith(filePrefix)
    );
    const uploaded = await put(`${prefix}${filename}`, file.buffer, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: file.mimetype,
    });
    if (prev.length > 0) await del(prev.map((b) => b.url));
    const metadata = await readBookMetadata(mode, bookKey, existingBlobs);
    await writeBookMetadata(mode, bookKey, {
      ...(metadata || {}),
      bookKey,
      [metaKey]: {
        ...(metadata?.[metaKey] || {}),
        audioFilename: filename,
        audioUrl: uploaded.url,
        audioTitle: cleanTitle,
      },
    });
    return { username: ctx.inputUsername, bookKey, audioUrl: uploaded.url, audioTitle: cleanTitle };
  }

  const userDir = getUserLocalDir(bookKey);
  await fs.mkdir(userDir, { recursive: true });
  const files = await fs.readdir(userDir, { withFileTypes: true }).catch(() => []);
  for (const f of files) {
    if (f.isFile() && f.name.startsWith(filePrefix)) {
      await fs.unlink(path.join(userDir, f.name)).catch(() => {});
    }
  }
  await fs.writeFile(path.join(userDir, filename), file.buffer);
  const audioUrl = resolveMediaUrl(mode, bookKey, filename, null, baseUrl);
  const metadata = await readBookMetadata(mode, bookKey);
  await writeBookMetadata(mode, bookKey, {
    ...(metadata || {}),
    bookKey,
    [metaKey]: {
      ...(metadata?.[metaKey] || {}),
      audioFilename: filename,
      audioUrl: `/uploads/${bookKey}/${encodeURIComponent(filename)}`,
      audioTitle: cleanTitle,
    },
  });
  return { username: ctx.inputUsername, bookKey, audioUrl, audioTitle: cleanTitle };
}

async function deleteSectionAudio({ rawUsername, filePrefix, metaKey }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const blobs = await listAllBlobsWithPrefix(prefix);
    const prev = blobs.filter((b) => b.pathname.slice(prefix.length).startsWith(filePrefix));
    if (prev.length > 0) await del(prev.map((b) => b.url));
  } else {
    const userDir = getUserLocalDir(bookKey);
    const files = await fs.readdir(userDir, { withFileTypes: true }).catch(() => []);
    for (const f of files) {
      if (f.isFile() && f.name.startsWith(filePrefix)) {
        await fs.unlink(path.join(userDir, f.name)).catch(() => {});
      }
    }
  }

  const metadata = await readBookMetadata(mode, bookKey);
  const sectionMeta = { ...(metadata?.[metaKey] || {}) };
  delete sectionMeta.audioFilename;
  delete sectionMeta.audioUrl;
  delete sectionMeta.audioTitle;
  await writeBookMetadata(mode, bookKey, { ...(metadata || {}), bookKey, [metaKey]: sectionMeta });
  return { username: ctx.inputUsername, bookKey, deleted: true };
}

export async function getGalleryMedia(rawUsername, baseUrl = "") {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;

  let blobs = null;
  if (mode === "vercel-blob") {
    blobs = await listAllBlobsWithPrefix(getUserBlobPrefix(bookKey));
  }
  const metadata = await readBookMetadata(mode, bookKey, blobs);
  const galleryMeta = metadata?.galleryMedia || {};
  const captions = galleryMeta.captions || {};

  let images = [];
  let audioUrl = null;

  if (mode === "vercel-blob" && blobs) {
    const prefix = getUserBlobPrefix(bookKey);
    images = blobs
      .map((b) => {
        const filename = b.pathname.slice(prefix.length);
        const parsed = parseIndexedSectionFilename(filename, "gallery-img__");
        if (!parsed) return null;
        return {
          index: parsed.index,
          filename,
          url: b.url,
          caption: captions[String(parsed.index)] || "",
          uploadedAt: b.uploadedAt,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.index - b.index || a.filename.localeCompare(b.filename));

    const audBlob = blobs.find((b) => b.pathname.slice(prefix.length).startsWith("gallery-aud__"));
    audioUrl = audBlob ? audBlob.url : galleryMeta.audioUrl || null;
  } else {
    const files = await fs.readdir(getUserLocalDir(bookKey), { withFileTypes: true }).catch(() => []);
    for (const f of files) {
      if (!f.isFile()) continue;
      const parsed = parseIndexedSectionFilename(f.name, "gallery-img__");
      if (parsed) {
        images.push({
          index: parsed.index,
          filename: f.name,
          url: resolveMediaUrl(mode, bookKey, f.name, null, baseUrl),
          caption: captions[String(parsed.index)] || "",
        });
      }
    }
    images.sort((a, b) => a.index - b.index || a.filename.localeCompare(b.filename));

    const audFile = files.find((f) => f.isFile() && f.name.startsWith("gallery-aud__"));
    audioUrl = audFile ? resolveMediaUrl(mode, bookKey, audFile.name, null, baseUrl) : null;
  }

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: mode,
    images,
    audioUrl,
    audioTitle: galleryMeta.audioTitle || null,
  };
}

export async function saveGalleryImage({ rawUsername, file, indexInput, captionInput, baseUrl = "" }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const ext = validateImageFile(file);

  const existing = await getGalleryMedia(bookKey, baseUrl);
  let targetIndex;
  if (indexInput !== undefined && indexInput !== null && indexInput !== "") {
    const parsedIdx = Number.parseInt(indexInput, 10);
    if (!Number.isInteger(parsedIdx) || parsedIdx < 0 || parsedIdx > 50) {
      throw new HttpError(400, "Invalid gallery image index.");
    }
    targetIndex = parsedIdx;
  } else {
    const maxIdx = existing.images.reduce((m, img) => Math.max(m, img.index), -1);
    targetIndex = maxIdx + 1;
  }

  const safeName = sanitizeBaseName(file.originalname, "gallery");
  const filename = `gallery-img__${targetIndex}__${Date.now()}__${safeName}.${ext}`;
  const prevMatches = existing.images.filter((img) => img.index === targetIndex);

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const uploaded = await put(`${prefix}${filename}`, file.buffer, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: file.mimetype,
    });
    if (prevMatches.length > 0) await del(prevMatches.map((m) => m.url));
    const blobs = await listAllBlobsWithPrefix(prefix);
    const metadata = await readBookMetadata(mode, bookKey, blobs);
    const galleryMeta = metadata?.galleryMedia || {};
    const captions = { ...(galleryMeta.captions || {}) };
    if (typeof captionInput === "string") {
      captions[String(targetIndex)] = captionInput.trim().slice(0, 140);
    }
    await writeBookMetadata(mode, bookKey, {
      ...(metadata || {}),
      bookKey,
      galleryMedia: { ...galleryMeta, captions },
    });
    return {
      username: ctx.inputUsername,
      bookKey,
      image: { index: targetIndex, filename, url: uploaded.url, caption: captions[String(targetIndex)] || "" },
    };
  }

  const userDir = getUserLocalDir(bookKey);
  await fs.mkdir(userDir, { recursive: true });
  for (const prev of prevMatches) {
    await fs.unlink(path.join(userDir, prev.filename)).catch(() => {});
  }
  await fs.writeFile(path.join(userDir, filename), file.buffer);
  const url = resolveMediaUrl(mode, bookKey, filename, null, baseUrl);

  const metadata = await readBookMetadata(mode, bookKey);
  const galleryMeta = metadata?.galleryMedia || {};
  const captions = { ...(galleryMeta.captions || {}) };
  if (typeof captionInput === "string") {
    captions[String(targetIndex)] = captionInput.trim().slice(0, 140);
  }
  await writeBookMetadata(mode, bookKey, {
    ...(metadata || {}),
    bookKey,
    galleryMedia: { ...galleryMeta, captions },
  });

  return {
    username: ctx.inputUsername,
    bookKey,
    image: { index: targetIndex, filename, url, caption: captions[String(targetIndex)] || "" },
  };
}

export async function deleteGalleryImage({ rawUsername, indexInput }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const index = Number.parseInt(indexInput, 10);
  if (!Number.isInteger(index) || index < 0 || index > 50) {
    throw new HttpError(400, "Invalid gallery image index.");
  }

  const existing = await getGalleryMedia(bookKey);
  const matches = existing.images.filter((img) => img.index === index);
  if (matches.length === 0) {
    throw new HttpError(404, `No gallery image found at index ${index}.`);
  }

  if (mode === "vercel-blob") {
    await del(matches.map((m) => m.url));
  } else {
    const userDir = getUserLocalDir(bookKey);
    for (const m of matches) {
      await fs.unlink(path.join(userDir, m.filename)).catch(() => {});
    }
  }

  const metadata = await readBookMetadata(mode, bookKey);
  const galleryMeta = metadata?.galleryMedia || {};
  const captions = { ...(galleryMeta.captions || {}) };
  delete captions[String(index)];
  await writeBookMetadata(mode, bookKey, {
    ...(metadata || {}),
    bookKey,
    galleryMedia: { ...galleryMeta, captions },
  });

  return { username: ctx.inputUsername, bookKey, deletedIndex: index };
}

export function saveGalleryAudio(opts) {
  return saveSectionAudio({
    ...opts,
    filePrefix: "gallery-aud__",
    metaKey: "galleryMedia",
    defaultTitle: "Gallery Music",
  });
}

export function deleteGalleryAudio(rawUsername) {
  return deleteSectionAudio({
    rawUsername,
    filePrefix: "gallery-aud__",
    metaKey: "galleryMedia",
  });
}

export async function getSpecialNoteMedia(rawUsername, baseUrl = "") {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;

  let blobs = null;
  if (mode === "vercel-blob") {
    blobs = await listAllBlobsWithPrefix(getUserBlobPrefix(bookKey));
  }
  const metadata = await readBookMetadata(mode, bookKey, blobs);
  const specialMeta = metadata?.specialNoteMedia || {};

  let audioUrl = null;
  if (mode === "vercel-blob" && blobs) {
    const prefix = getUserBlobPrefix(bookKey);
    const audBlob = blobs.find((b) => b.pathname.slice(prefix.length).startsWith("special-aud__"));
    audioUrl = audBlob ? audBlob.url : specialMeta.audioUrl || null;
  } else {
    const files = await fs.readdir(getUserLocalDir(bookKey), { withFileTypes: true }).catch(() => []);
    const audFile = files.find((f) => f.isFile() && f.name.startsWith("special-aud__"));
    audioUrl = audFile ? resolveMediaUrl(mode, bookKey, audFile.name, null, baseUrl) : null;
  }

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: mode,
    audioUrl,
    audioTitle: specialMeta.audioTitle || null,
  };
}

export function saveSpecialNoteAudio(opts) {
  return saveSectionAudio({
    ...opts,
    filePrefix: "special-aud__",
    metaKey: "specialNoteMedia",
    defaultTitle: "Special Note Audio",
  });
}

export function deleteSpecialNoteAudio(rawUsername) {
  return deleteSectionAudio({
    rawUsername,
    filePrefix: "special-aud__",
    metaKey: "specialNoteMedia",
  });
}

export function saveArrowAudio(opts) {
  return saveSectionAudio({
    ...opts,
    filePrefix: "arrow-aud__",
    metaKey: "arrowMedia",
    defaultTitle: "Arrow Sound",
  });
}

export function deleteArrowAudio(rawUsername) {
  return deleteSectionAudio({
    rawUsername,
    filePrefix: "arrow-aud__",
    metaKey: "arrowMedia",
  });
}

// ---------------------------------------------------------------------------
// Ending Video (supports server upload + direct Vercel Blob client upload)
// ---------------------------------------------------------------------------

const VIDEO_EXT_PATTERN = /\.(mp4|webm|mov|m4v|avi|mkv|ogv)$/i;

export function validateVideoFile(file) {
  if (!file) {
    throw new HttpError(400, "No video file provided. Send multipart/form-data with field name 'video'.");
  }
  const mime = String(file.mimetype || "").split(";")[0].trim().toLowerCase();
  let ext = null;
  if (mime.startsWith("video/")) {
    ext = mime.slice("video/".length).replace("quicktime", "mov").replace(/[^a-z0-9]/g, "") || "mp4";
  }
  if (!ext && file.originalname) {
    const m = VIDEO_EXT_PATTERN.exec(file.originalname);
    if (m) ext = m[1].toLowerCase();
  }
  if (!ext) {
    throw new HttpError(400, `Unsupported video file '${file.mimetype || file.originalname}'.`);
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new HttpError(413, `Video exceeds ${Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB server limit.`);
  }
  return ext;
}

export async function getBookVideo(rawUsername, baseUrl = "") {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;

  let blobs = null;
  if (mode === "vercel-blob") {
    blobs = await listAllBlobsWithPrefix(getUserBlobPrefix(bookKey));
  }
  const metadata = await readBookMetadata(mode, bookKey, blobs);
  const videoMeta = metadata?.videoMedia || {};

  let videoUrl = null;
  if (mode === "vercel-blob" && blobs) {
    const prefix = getUserBlobPrefix(bookKey);
    const vidBlob = blobs.find((b) => b.pathname.slice(prefix.length).startsWith("ending-vid__"));
    videoUrl = vidBlob ? vidBlob.url : videoMeta.videoUrl || null;
  } else {
    const files = await fs.readdir(getUserLocalDir(bookKey), { withFileTypes: true }).catch(() => []);
    const vidFile = files.find((f) => f.isFile() && f.name.startsWith("ending-vid__"));
    videoUrl = vidFile ? resolveMediaUrl(mode, bookKey, vidFile.name, null, baseUrl) : null;
  }

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: mode,
    videoUrl,
    videoTitle: videoMeta.videoTitle || null,
  };
}

export async function saveBookVideo({ rawUsername, file, titleInput, baseUrl = "" }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const ext = validateVideoFile(file);

  const safeName = sanitizeBaseName(file.originalname, "ending-video");
  const filename = `ending-vid__${Date.now()}__${safeName}.${ext}`;
  const cleanTitle = String(titleInput || file.originalname || "Surprise Video")
    .trim()
    .slice(0, 120);

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const existingBlobs = await listAllBlobsWithPrefix(prefix);
    const prev = existingBlobs.filter((b) =>
      b.pathname.slice(prefix.length).startsWith("ending-vid__")
    );
    const uploaded = await put(`${prefix}${filename}`, file.buffer, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: file.mimetype,
    });
    if (prev.length > 0) await del(prev.map((b) => b.url));
    const metadata = await readBookMetadata(mode, bookKey, existingBlobs);
    await writeBookMetadata(mode, bookKey, {
      ...(metadata || {}),
      bookKey,
      videoMedia: {
        ...(metadata?.videoMedia || {}),
        videoFilename: filename,
        videoUrl: uploaded.url,
        videoTitle: cleanTitle,
      },
    });
    return { username: ctx.inputUsername, bookKey, videoUrl: uploaded.url, videoTitle: cleanTitle };
  }

  const userDir = getUserLocalDir(bookKey);
  await fs.mkdir(userDir, { recursive: true });
  const files = await fs.readdir(userDir, { withFileTypes: true }).catch(() => []);
  for (const f of files) {
    if (f.isFile() && f.name.startsWith("ending-vid__")) {
      await fs.unlink(path.join(userDir, f.name)).catch(() => {});
    }
  }
  await fs.writeFile(path.join(userDir, filename), file.buffer);
  const videoUrl = resolveMediaUrl(mode, bookKey, filename, null, baseUrl);
  const metadata = await readBookMetadata(mode, bookKey);
  await writeBookMetadata(mode, bookKey, {
    ...(metadata || {}),
    bookKey,
    videoMedia: {
      ...(metadata?.videoMedia || {}),
      videoFilename: filename,
      videoUrl: `/uploads/${bookKey}/${encodeURIComponent(filename)}`,
      videoTitle: cleanTitle,
    },
  });
  return { username: ctx.inputUsername, bookKey, videoUrl, videoTitle: cleanTitle };
}

export async function createBookVideoClientToken({ rawUsername, filename: origName }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  if (mode !== "vercel-blob") {
    throw new HttpError(400, "Client token upload is only used in Vercel Blob mode.");
  }

  const extMatch = VIDEO_EXT_PATTERN.exec(origName || "");
  const ext = extMatch ? extMatch[1].toLowerCase() : "mp4";
  const safeName = sanitizeBaseName(origName, "ending-video");
  const filename = `ending-vid__${Date.now()}__${safeName}.${ext}`;
  const pathname = `${getUserBlobPrefix(bookKey)}${filename}`;

  const clientToken = await generateClientTokenFromReadWriteToken({
    pathname,
    allowedContentTypes: ["video/*"],
    maximumSizeInBytes: 150 * 1024 * 1024,
    addRandomSuffix: false,
    allowOverwrite: true,
  });

  return { clientToken, pathname, filename, bookKey };
}

export async function completeBookVideoUpload({ rawUsername, url, pathname, titleInput }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;

  if (!url) {
    throw new HttpError(400, "Missing uploaded video URL.");
  }

  const cleanTitle = String(titleInput || "Surprise Video").trim().slice(0, 120);
  const filename = path.basename(pathname || url);

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const existingBlobs = await listAllBlobsWithPrefix(prefix);
    const prev = existingBlobs.filter(
      (b) => b.pathname.slice(prefix.length).startsWith("ending-vid__") && b.url !== url
    );
    if (prev.length > 0) await del(prev.map((b) => b.url));
  }

  const metadata = await readBookMetadata(mode, bookKey);
  await writeBookMetadata(mode, bookKey, {
    ...(metadata || {}),
    bookKey,
    videoMedia: {
      ...(metadata?.videoMedia || {}),
      videoFilename: filename,
      videoUrl: url,
      videoTitle: cleanTitle,
    },
  });

  return { username: ctx.inputUsername, bookKey, videoUrl: url, videoTitle: cleanTitle };
}

export async function deleteBookVideo(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const blobs = await listAllBlobsWithPrefix(prefix);
    const prev = blobs.filter((b) => b.pathname.slice(prefix.length).startsWith("ending-vid__"));
    if (prev.length > 0) await del(prev.map((b) => b.url));
  } else {
    const userDir = getUserLocalDir(bookKey);
    const files = await fs.readdir(userDir, { withFileTypes: true }).catch(() => []);
    for (const f of files) {
      if (f.isFile() && f.name.startsWith("ending-vid__")) {
        await fs.unlink(path.join(userDir, f.name)).catch(() => {});
      }
    }
  }

  const metadata = await readBookMetadata(mode, bookKey);
  const videoMedia = { ...(metadata?.videoMedia || {}) };
  delete videoMedia.videoFilename;
  delete videoMedia.videoUrl;
  delete videoMedia.videoTitle;
  await writeBookMetadata(mode, bookKey, { ...(metadata || {}), bookKey, videoMedia });
  return { username: ctx.inputUsername, bookKey, deleted: true };
}

// ---------------------------------------------------------------------------
// Candle-Blowing Wish Photos & Unique Share Route
// ---------------------------------------------------------------------------

function generateWishShareId(bookKey) {
  const slug = String(bookKey || "wishes")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "wishes";
  return `${slug}-${crypto.randomBytes(4).toString("hex")}`;
}

function parseWishShareId(raw) {
  const clean = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "")
    .slice(0, 80);
  if (!clean || clean.length < 3) {
    throw new HttpError(400, "Invalid wish share link.");
  }
  return clean;
}

async function readWishSharePointer(mode, shareId) {
  if (mode === "vercel-blob") {
    return await readBlobJsonByPathname(`wish-shares/${shareId}.json`, null, null);
  }
  return await readLocalJson(
    path.join(LOCAL_INDEX_DIR, "wish-shares", `${shareId}.json`),
    null
  );
}

async function writeWishSharePointer(mode, shareId, payload) {
  if (mode === "vercel-blob") {
    await writeBlobJson(`wish-shares/${shareId}.json`, payload);
  } else {
    await writeLocalJson(
      path.join(LOCAL_INDEX_DIR, "wish-shares", `${shareId}.json`),
      payload
    );
  }
}

async function deleteWishSharePointer(mode, shareId) {
  if (!shareId) return;
  if (mode === "vercel-blob") {
    const blobs = await listAllBlobsWithPrefix(`wish-shares/${shareId}.json`);
    const exact = blobs.filter((b) => b.pathname === `wish-shares/${shareId}.json`);
    if (exact.length > 0) await del(exact.map((b) => b.url));
  } else {
    await fs
      .unlink(path.join(LOCAL_INDEX_DIR, "wish-shares", `${shareId}.json`))
      .catch(() => {});
  }
}

async function ensureBookWishShareId(mode, bookKey, metadata = null, existingBlobs = null) {
  const meta = metadata || (await readBookMetadata(mode, bookKey, existingBlobs));
  if (meta?.wishShareId) {
    return { shareId: meta.wishShareId, metadata: meta };
  }
  const shareId = generateWishShareId(bookKey);
  const nextMeta = {
    ...(meta || {}),
    bookKey,
    wishShareId: shareId,
  };
  await writeBookMetadata(mode, bookKey, nextMeta);
  await writeWishSharePointer(mode, shareId, { bookKey, shareId });
  return { shareId, metadata: nextMeta };
}

function parseWishPhotoFilename(filename) {
  const match = /^wish-photo__(\d+)__([a-z0-9_-]+)\.[a-z0-9]+$/i.exec(filename);
  if (!match) return null;
  return {
    timestamp: Number.parseInt(match[1], 10),
    id: match[2],
  };
}

async function collectWishPhotosForBook(mode, bookKey, metadata, existingBlobs = null, baseUrl = "") {
  const wishMeta = metadata?.wishPhotoMeta || {};
  let photos = [];

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const blobs = existingBlobs || (await listAllBlobsWithPrefix(prefix));
    photos = blobs
      .map((b) => {
        const filename = b.pathname.slice(prefix.length);
        const parsed = parseWishPhotoFilename(filename);
        if (!parsed) return null;
        const itemMeta = wishMeta[filename] || {};
        return {
          id: parsed.id,
          filename,
          url: b.url,
          caption: itemMeta.caption || "",
          createdAt: itemMeta.createdAt || new Date(parsed.timestamp).toISOString(),
          timestamp: parsed.timestamp,
        };
      })
      .filter(Boolean);
  } else {
    const files = await fs.readdir(getUserLocalDir(bookKey), { withFileTypes: true }).catch(() => []);
    for (const f of files) {
      if (!f.isFile()) continue;
      const parsed = parseWishPhotoFilename(f.name);
      if (!parsed) continue;
      const itemMeta = wishMeta[f.name] || {};
      photos.push({
        id: parsed.id,
        filename: f.name,
        url: resolveMediaUrl(mode, bookKey, f.name, null, baseUrl),
        caption: itemMeta.caption || "",
        createdAt: itemMeta.createdAt || new Date(parsed.timestamp).toISOString(),
        timestamp: parsed.timestamp,
      });
    }
  }

  photos.sort((a, b) => b.timestamp - a.timestamp || b.filename.localeCompare(a.filename));
  return photos;
}

export async function listWishPhotos(rawUsername, baseUrl = "") {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;

  const existingBlobs =
    mode === "vercel-blob" ? await listAllBlobsWithPrefix(getUserBlobPrefix(bookKey)) : null;
  const { shareId, metadata } = await ensureBookWishShareId(
    mode,
    bookKey,
    ctx.metadata,
    existingBlobs
  );

  const photos = await collectWishPhotosForBook(mode, bookKey, metadata, existingBlobs, baseUrl);
  const name = metadata?.name || metadata?.normalUsername || bookKey;
  const normalUsername = metadata?.normalUsername || bookKey;

  return {
    username: ctx.inputUsername,
    bookKey,
    name,
    normalUsername,
    shareId,
    sharePath: `/wishes/${shareId}`,
    photos,
    count: photos.length,
  };
}

export async function saveWishPhoto({ rawUsername, file, captionInput, baseUrl = "" }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const ext = validateImageFile(file);

  const existingBlobs =
    mode === "vercel-blob" ? await listAllBlobsWithPrefix(getUserBlobPrefix(bookKey)) : null;
  const { shareId, metadata } = await ensureBookWishShareId(
    mode,
    bookKey,
    ctx.metadata,
    existingBlobs
  );

  const now = Date.now();
  const id = crypto.randomBytes(3).toString("hex");
  const filename = `wish-photo__${now}__${id}.${ext}`;
  const createdAt = new Date(now).toISOString();
  const caption =
    typeof captionInput === "string" && captionInput.trim()
      ? captionInput.trim().slice(0, 140)
      : `Wish made, ${metadata?.name || metadata?.normalUsername || bookKey}!`;

  let photoUrl = "";
  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const uploaded = await put(`${prefix}${filename}`, file.buffer, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: file.mimetype || "image/jpeg",
    });
    photoUrl = uploaded.url;
  } else {
    const userDir = getUserLocalDir(bookKey);
    await fs.mkdir(userDir, { recursive: true });
    await fs.writeFile(path.join(userDir, filename), file.buffer);
    photoUrl = resolveMediaUrl(mode, bookKey, filename, null, baseUrl);
  }

  const nextWishMeta = {
    ...(metadata?.wishPhotoMeta || {}),
    [filename]: { caption, createdAt },
  };
  await writeBookMetadata(mode, bookKey, {
    ...(metadata || {}),
    bookKey,
    wishShareId: shareId,
    wishPhotoMeta: nextWishMeta,
  });

  return {
    username: ctx.inputUsername,
    bookKey,
    shareId,
    sharePath: `/wishes/${shareId}`,
    photo: {
      id,
      filename,
      url: photoUrl,
      caption,
      createdAt,
      timestamp: now,
    },
  };
}

export async function deleteWishPhoto({ rawUsername, filenameInput }) {
  const ctx = await resolveBookContext(rawUsername);
  const mode = ctx.mode;
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const filename = String(filenameInput || "").trim();
  if (!parseWishPhotoFilename(filename)) {
    throw new HttpError(400, "Invalid wish photo filename.");
  }

  if (mode === "vercel-blob") {
    const prefix = getUserBlobPrefix(bookKey);
    const blobs = await listAllBlobsWithPrefix(`${prefix}${filename}`);
    const exact = blobs.filter((b) => b.pathname === `${prefix}${filename}`);
    if (exact.length === 0) {
      throw new HttpError(404, "Wish photo not found.");
    }
    await del(exact.map((b) => b.url));
  } else {
    const filePath = path.join(getUserLocalDir(bookKey), filename);
    const st = await fs.stat(filePath).catch(() => null);
    if (!st?.isFile()) {
      throw new HttpError(404, "Wish photo not found.");
    }
    await fs.unlink(filePath);
  }

  const metadata = await readBookMetadata(mode, bookKey);
  const nextWishMeta = { ...(metadata?.wishPhotoMeta || {}) };
  delete nextWishMeta[filename];
  await writeBookMetadata(mode, bookKey, {
    ...(metadata || {}),
    bookKey,
    wishPhotoMeta: nextWishMeta,
  });

  return { deleted: true, bookKey, filename };
}

export async function getWishPhotosByShareId(rawShareId, baseUrl = "") {
  const mode = assertStorageReady();
  const shareId = parseWishShareId(rawShareId);

  const pointer = await readWishSharePointer(mode, shareId);
  let bookKey = pointer?.bookKey || null;
  let metadata = bookKey ? await readBookMetadata(mode, bookKey) : null;

  // Fallback scan if pointer file was missing
  if (!bookKey || !metadata) {
    const { records } = await listUsers();
    const matched = records.find((r) => r.wishShareId === shareId);
    if (matched) {
      bookKey = matched.bookKey;
      metadata = await readBookMetadata(mode, bookKey);
      await writeWishSharePointer(mode, shareId, { bookKey, shareId }).catch(() => {});
    }
  }

  if (!bookKey || !metadata || (metadata.wishShareId && metadata.wishShareId !== shareId)) {
    throw new HttpError(404, "Shared wish photo gallery not found.");
  }

  const photos = await collectWishPhotosForBook(mode, bookKey, metadata, null, baseUrl);
  return {
    shareId,
    sharePath: `/wishes/${shareId}`,
    bookKey,
    name: metadata.name || metadata.normalUsername || bookKey,
    normalUsername: metadata.normalUsername || bookKey,
    photos,
    count: photos.length,
  };
}