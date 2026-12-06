import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { put, list, del, copy } from "@vercel/blob";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const LOCAL_UPLOADS_DIR = path.resolve(__dirname, "..", "uploads");
const LOCAL_INDEX_DIR = path.join(LOCAL_UPLOADS_DIR, "_index");
export const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB (safe under Vercel's 4.5 MB limit)

export const ALLOWED_IMAGE_MIME_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/jpg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["image/avif", "avif"],
]);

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
  const ext = ALLOWED_IMAGE_MIME_TYPES.get(file.mimetype);
  if (!ext) {
    throw new HttpError(
      400,
      `Unsupported image type '${file.mimetype}'. Allowed: JPEG, PNG, WebP, GIF, AVIF.`
    );
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new HttpError(413, `Image exceeds ${MAX_FILE_SIZE_BYTES / (1024 * 1024)} MB limit.`);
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
  const ctx = await resolveBookContext(rawUsername);
  if (!ctx.bookKey) {
    return {
      exists: false,
      username: ctx.inputUsername,
      storage: ctx.mode,
    };
  }

  const { mode, bookKey, role, metadata } = ctx;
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
    username: ctx.inputUsername,
    role,
    bookKey,
    folder: mode === "vercel-blob" ? getUserBlobPrefix(bookKey) : `uploads/${bookKey}/`,
    storage: mode,
    user: {
      username: ctx.inputUsername,
      role,
      bookKey,
      adminUsername: metadata?.adminUsername || "",
      normalUsername: metadata?.normalUsername || bookKey,
      name: metadata?.name || metadata?.normalUsername || bookKey,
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

  const bookKey = normalUsername;
  const existingMeta = await readBookMetadata(mode, bookKey);
  const cleanName = String(name || "").trim().slice(0, 60) || normalUsername;
  const createdAt = existingMeta?.createdAt || new Date().toISOString();

  await writeBookMetadata(mode, bookKey, {
    ...(existingMeta || {}),
    bookKey,
    adminUsername,
    normalUsername,
    name: cleanName,
    createdAt,
    captions: existingMeta?.captions || {},
    audioMeta: existingMeta?.audioMeta || {},
  });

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
      createdAt,
      imageCount: 0,
      audioCount: 0,
    },
  };
}

export async function updateUser({ rawTargetUsername, rawAdminUsername, rawNormalUsername, name }) {
  const ctx = await resolveBookContext(rawTargetUsername);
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
  const ctx = await resolveBookContext(rawTargetUsername);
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
