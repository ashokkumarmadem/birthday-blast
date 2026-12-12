import path from "node:path";
import crypto from "node:crypto";
import { connectToDatabase, isMongoConfigured } from "./lib/mongodb.js";
import {
  isCloudinaryConfigured,
  getBookCloudinaryFolder,
  uploadBufferToCloudinary,
  createSignedCloudinaryUpload,
  validateDirectCloudinaryAsset,
  deleteCloudinaryAssets,
  deleteBookCloudinaryFolder,
} from "./lib/cloudinary.js";
import { Book, MediaAsset, MEDIA_CATEGORIES } from "./models.js";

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
  ["audio/flac", "flac"],
]);

const AUDIO_EXT_PATTERN = /\.(mp3|wav|ogg|m4a|aac|webm|flac)$/i;
const VIDEO_EXT_PATTERN = /\.(mp4|webm|mov|m4v|avi|mkv|ogv)$/i;

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function getStorageMode() {
  if (isMongoConfigured() && isCloudinaryConfigured()) {
    return "cloudinary+mongodb";
  }
  return "misconfigured";
}

async function assertStorageReady() {
  const missing = [];
  if (!isMongoConfigured()) missing.push("MONGODB_URI");
  if (!process.env.CLOUDINARY_CLOUD_NAME) missing.push("CLOUDINARY_CLOUD_NAME");
  if (!process.env.CLOUDINARY_API_KEY) missing.push("CLOUDINARY_API_KEY");
  if (!process.env.CLOUDINARY_API_SECRET) missing.push("CLOUDINARY_API_SECRET");

  if (missing.length > 0) {
    throw new HttpError(
      503,
      `Storage is not configured. Missing environment variables: ${missing.join(", ")}.`
    );
  }

  await connectToDatabase();
  return "cloudinary+mongodb";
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
    throw new HttpError(
      400,
      "No image file provided. Send multipart/form-data with field name 'image'."
    );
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
    throw new HttpError(
      400,
      `Unsupported file '${file.mimetype || file.originalname}'. Please upload an image.`
    );
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new HttpError(
      413,
      `Image exceeds ${Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB limit.`
    );
  }
  return ext;
}

export function validateAudioFile(file) {
  if (!file) {
    throw new HttpError(
      400,
      "No audio file provided. Send multipart/form-data with field name 'audio'."
    );
  }
  const baseMime = String(file.mimetype || "").split(";")[0].trim().toLowerCase();
  let ext = ALLOWED_AUDIO_MIME_TYPES.get(baseMime);
  if (!ext && baseMime.startsWith("audio/")) {
    ext = baseMime.slice("audio/".length).replace(/[^a-z0-9]/g, "") || "mp3";
  }
  if (!ext && file.originalname) {
    const m = AUDIO_EXT_PATTERN.exec(file.originalname);
    if (m) ext = m[1].toLowerCase();
  }
  if (!ext) {
    throw new HttpError(
      400,
      `Unsupported audio type '${file.mimetype || file.originalname}'. Allowed: MP3, WAV, OGG, M4A, AAC, WebM.`
    );
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new HttpError(
      413,
      `Audio exceeds ${Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB server limit.`
    );
  }
  return ext;
}

export function validateVideoFile(file) {
  if (!file) {
    throw new HttpError(
      400,
      "No video file provided. Send multipart/form-data with field name 'video'."
    );
  }
  const mime = String(file.mimetype || "").split(";")[0].trim().toLowerCase();
  let ext = null;
  if (mime.startsWith("video/")) {
    ext =
      mime
        .slice("video/".length)
        .replace("quicktime", "mov")
        .replace(/[^a-z0-9]/g, "") || "mp4";
  }
  if (!ext && file.originalname) {
    const m = VIDEO_EXT_PATTERN.exec(file.originalname);
    if (m) ext = m[1].toLowerCase();
  }
  if (!ext) {
    throw new HttpError(
      400,
      `Unsupported video file '${file.mimetype || file.originalname}'.`
    );
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new HttpError(
      413,
      `Video exceeds ${Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB server limit.`
    );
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

function buildStoredFilename(prefixChar, index, originalname, ext, fallback = "media") {
  const safeName = sanitizeBaseName(originalname, fallback);
  return `${prefixChar}${index}__${Date.now()}__${safeName}.${ext}`;
}

function mapToPlainObject(mapOrObj) {
  if (!mapOrObj) return {};
  if (mapOrObj instanceof Map) {
    return Object.fromEntries(mapOrObj.entries());
  }
  return { ...mapOrObj };
}

function generateWishShareId(bookKey) {
  const slug =
    String(bookKey || "wishes")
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

function parseWishPhotoFilename(filename) {
  const match = /^wish-photo__(\d+)__([a-z0-9_-]+)\.[a-z0-9]+$/i.exec(filename);
  if (!match) return null;
  return {
    timestamp: Number.parseInt(match[1], 10),
    id: match[2],
  };
}

function wrapStorageError(err) {
  if (err instanceof HttpError) return err;
  if (err?.status && err.status >= 400 && err.status < 600) {
    return new HttpError(err.status, err.message);
  }
  return err;
}

// ---------------------------------------------------------------------------
// Book Lookup & Resolution (MongoDB Atlas)
// ---------------------------------------------------------------------------

async function findBookByUsername(username) {
  return Book.findOne({
    $or: [
      { adminUsername: username },
      { normalUsername: username },
      { bookKey: username },
    ],
  }).lean();
}

function determineRole(book, inputUsername) {
  if (!book) return null;
  const hasExplicitCreds = Boolean(book.adminUsername || book.normalUsername);
  if (hasExplicitCreds) {
    if (book.adminUsername === inputUsername) return "admin";
    if (book.normalUsername === inputUsername) return "user";
    if (book.bookKey === inputUsername) return "user";
    return null;
  }
  return book.bookKey === inputUsername ? "user" : null;
}

async function resolveBookContext(rawUsername) {
  const mode = await assertStorageReady();
  const inputUsername = parseUsername(rawUsername);
  const book = await findBookByUsername(inputUsername);

  if (book) {
    const role = determineRole(book, inputUsername) || "user";
    return {
      mode,
      inputUsername,
      bookKey: book.bookKey,
      role,
      book,
    };
  }

  return {
    mode,
    inputUsername,
    bookKey: null,
    role: null,
    book: null,
  };
}

async function ensureBookDoc(bookKey) {
  const existing = await Book.findOne({ bookKey }).lean();
  if (existing) {
    if (!existing.wishShareId) {
      const shareId = generateWishShareId(bookKey);
      return Book.findOneAndUpdate(
        { bookKey },
        { $set: { wishShareId: shareId } },
        { new: true }
      ).lean();
    }
    return existing;
  }

  return Book.findOneAndUpdate(
    { bookKey },
    {
      $setOnInsert: {
        bookKey,
        adminUsername: "",
        normalUsername: bookKey,
        name: bookKey,
        wishShareId: generateWishShareId(bookKey),
      },
    },
    { upsert: true, new: true }
  ).lean();
}

// ---------------------------------------------------------------------------
// Signed Cloudinary Upload Helper (for direct browser uploads)
// ---------------------------------------------------------------------------

export async function createSignedUploadToken({ rawUsername, category = "media", filename = "" }) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;

  const cleanCategory = MEDIA_CATEGORIES.includes(category) ? category : "media";
  const safeName = sanitizeBaseName(filename, cleanCategory.replace(/_/g, "-"));
  const publicId = `${cleanCategory}__${Date.now()}__${safeName}`;

  try {
    const signed = createSignedCloudinaryUpload({ bookKey, publicId });
    return {
      ...signed,
      bookKey,
      category: cleanCategory,
    };
  } catch (err) {
    throw wrapStorageError(err);
  }
}

// ---------------------------------------------------------------------------
// User Management (Dual Username: Admin + Normal/Child)
// ---------------------------------------------------------------------------

export async function listUsers() {
  await assertStorageReady();

  const [books, assetCounts] = await Promise.all([
    Book.find({}).sort({ bookKey: 1 }).lean(),
    MediaAsset.aggregate([
      {
        $match: {
          category: { $in: ["book_image", "book_audio"] },
        },
      },
      {
        $group: {
          _id: { bookKey: "$bookKey", category: "$category" },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const countMap = new Map();
  for (const row of assetCounts) {
    const key = row._id.bookKey;
    if (!countMap.has(key)) {
      countMap.set(key, { imageCount: 0, audioCount: 0 });
    }
    const entry = countMap.get(key);
    if (row._id.category === "book_image") entry.imageCount = row.count;
    if (row._id.category === "book_audio") entry.audioCount = row.count;
  }

  const records = books.map((book) => {
    const counts = countMap.get(book.bookKey) || { imageCount: 0, audioCount: 0 };
    return {
      bookKey: book.bookKey,
      adminUsername: book.adminUsername || "",
      normalUsername: book.normalUsername || book.bookKey,
      name: book.name || book.normalUsername || book.bookKey,
      wishShareId: book.wishShareId || null,
      createdAt: book.createdAt ? new Date(book.createdAt).toISOString() : null,
      updatedAt: book.updatedAt ? new Date(book.updatedAt).toISOString() : null,
      imageCount: counts.imageCount,
      audioCount: counts.audioCount,
    };
  });

  return {
    users: records.map((r) => r.normalUsername),
    records,
    count: records.length,
  };
}

export async function checkUser(rawUsername) {
  const mode = await assertStorageReady();
  const inputUsername = parseUsername(rawUsername);
  const book = await findBookByUsername(inputUsername);

  if (!book) {
    return {
      exists: false,
      username: inputUsername,
      storage: mode,
    };
  }

  const role = determineRole(book, inputUsername);
  if (!role) {
    return {
      exists: false,
      username: inputUsername,
      storage: mode,
    };
  }

  const [imageCount, audioCount] = await Promise.all([
    MediaAsset.countDocuments({ bookKey: book.bookKey, category: "book_image" }),
    MediaAsset.countDocuments({ bookKey: book.bookKey, category: "book_audio" }),
  ]);

  return {
    exists: true,
    username: inputUsername,
    role,
    bookKey: book.bookKey,
    folder: `${getBookCloudinaryFolder(book.bookKey)}/`,
    storage: mode,
    user: {
      username: inputUsername,
      role,
      bookKey: book.bookKey,
      adminUsername: book.adminUsername || "",
      normalUsername: book.normalUsername || book.bookKey,
      name: book.name || book.normalUsername || book.bookKey,
      personalize: book.personalize || null,
      createdAt: book.createdAt ? new Date(book.createdAt).toISOString() : null,
      imageCount,
      audioCount,
    },
  };
}

export async function createUser({ rawAdminUsername, rawNormalUsername, name }) {
  const mode = await assertStorageReady();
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

  // Check if a different book already owns either username
  const conflicting = await Book.findOne({
    $or: [
      { adminUsername },
      { normalUsername: adminUsername },
      { adminUsername: normalUsername },
      { normalUsername },
    ],
  }).lean();

  if (
    conflicting &&
    !(
      conflicting.adminUsername === adminUsername &&
      conflicting.normalUsername === normalUsername
    )
  ) {
    const takenName =
      conflicting.adminUsername === adminUsername ||
      conflicting.normalUsername === adminUsername
        ? adminUsername
        : normalUsername;
    throw new HttpError(409, `Username '@${takenName}' is already assigned to another book.`);
  }

  let bookKey = conflicting?.bookKey || normalUsername;
  if (!conflicting) {
    const existingByKey = await Book.findOne({ bookKey }).lean();
    if (existingByKey) {
      bookKey = `${normalUsername}-${Date.now().toString(36).slice(-4)}`;
    }
  }

  const cleanName = String(name || "").trim().slice(0, 60) || normalUsername;
  const wishShareId = conflicting?.wishShareId || generateWishShareId(bookKey);

  const saved = await Book.findOneAndUpdate(
    { bookKey },
    {
      $set: {
        adminUsername,
        normalUsername,
        name: cleanName,
        wishShareId,
      },
      $setOnInsert: {
        bookKey,
      },
    },
    { upsert: true, new: true }
  ).lean();

  const [imageCount, audioCount] = await Promise.all([
    MediaAsset.countDocuments({ bookKey, category: "book_image" }),
    MediaAsset.countDocuments({ bookKey, category: "book_audio" }),
  ]);

  return {
    bookKey,
    folder: `${getBookCloudinaryFolder(bookKey)}/`,
    storage: mode,
    user: {
      username: adminUsername,
      role: "admin",
      bookKey,
      adminUsername,
      normalUsername,
      name: saved.name || cleanName,
      wishShareId: saved.wishShareId,
      createdAt: saved.createdAt ? new Date(saved.createdAt).toISOString() : null,
      imageCount,
      audioCount,
    },
  };
}

export async function updateUser({ rawTargetUsername, rawAdminUsername, rawNormalUsername, name }) {
  await assertStorageReady();
  const target = parseUsername(rawTargetUsername);
  const book = await findBookByUsername(target);

  if (!book) {
    throw new HttpError(404, `User '@${target}' not found.`);
  }

  const bookKey = book.bookKey;
  const oldAdmin = book.adminUsername || "";
  const oldNormal = book.normalUsername || bookKey;

  const nextAdmin =
    rawAdminUsername !== undefined
      ? parseUsername(rawAdminUsername, "admin username")
      : oldAdmin;
  const nextNormal =
    rawNormalUsername !== undefined
      ? parseUsername(rawNormalUsername, "normal username")
      : oldNormal;
  const nextName =
    name !== undefined
      ? String(name || "").trim().slice(0, 60) || nextNormal
      : book.name || nextNormal;

  if (!nextAdmin) {
    throw new HttpError(400, "Admin username is required.");
  }

  const conflictingAdmin = await Book.findOne({
    bookKey: { $ne: bookKey },
    $or: [{ adminUsername: nextAdmin }, { normalUsername: nextAdmin }],
  }).lean();
  if (conflictingAdmin) {
    throw new HttpError(409, `Username '@${nextAdmin}' is already assigned to another book.`);
  }

  const conflictingNormal = await Book.findOne({
    bookKey: { $ne: bookKey },
    $or: [{ adminUsername: nextNormal }, { normalUsername: nextNormal }],
  }).lean();
  if (conflictingNormal) {
    throw new HttpError(409, `Username '@${nextNormal}' is already assigned to another book.`);
  }

  const updated = await Book.findOneAndUpdate(
    { bookKey },
    {
      $set: {
        adminUsername: nextAdmin,
        normalUsername: nextNormal,
        name: nextName,
      },
    },
    { new: true }
  ).lean();

  return {
    bookKey,
    user: {
      bookKey,
      adminUsername: updated.adminUsername,
      normalUsername: updated.normalUsername,
      name: updated.name,
      createdAt: updated.createdAt ? new Date(updated.createdAt).toISOString() : null,
    },
  };
}

export async function deleteUser(rawTargetUsername) {
  await assertStorageReady();
  const target = parseUsername(rawTargetUsername);
  const book = await findBookByUsername(target);

  if (!book) {
    throw new HttpError(404, `User '@${target}' not found.`);
  }

  const bookKey = book.bookKey;
  const assets = await MediaAsset.find({ bookKey }).lean();

  if (assets.length > 0) {
    await deleteCloudinaryAssets(assets);
  }
  await deleteBookCloudinaryFolder(bookKey).catch(() => null);

  await Promise.all([
    MediaAsset.deleteMany({ bookKey }),
    Book.deleteOne({ bookKey }),
  ]);

  return {
    deleted: true,
    bookKey,
    adminUsername: book.adminUsername || "",
    normalUsername: book.normalUsername || bookKey,
  };
}

// ---------------------------------------------------------------------------
// Shared Media Upload / Replace / Delete Helpers
// ---------------------------------------------------------------------------

async function uploadOrRegisterAsset({
  bookKey,
  category,
  index = 0,
  file = null,
  directAsset = null,
  validateFileFn,
  buildFilenameFn,
  defaultFilename,
  title = "",
  caption = "",
  photoId = null,
  replaceSlot = true,
}) {
  let uploaded;
  let filename;
  let contentType = "";
  let size = 0;

  if (directAsset && (directAsset.secure_url || directAsset.url) && directAsset.public_id) {
    try {
      uploaded = validateDirectCloudinaryAsset(bookKey, directAsset);
    } catch (err) {
      throw wrapStorageError(err);
    }
    const ext = uploaded.format || path.extname(directAsset.filename || "").replace(/^\./, "") || "bin";
    filename =
      String(directAsset.filename || "").trim() ||
      buildFilenameFn(ext || "bin") ||
      defaultFilename;
    contentType = String(directAsset.contentType || "");
    size = uploaded.bytes || 0;
  } else {
    const ext = validateFileFn(file);
    filename = buildFilenameFn(ext);
    const publicId = filename.replace(/\.[^.]+$/, "");
    try {
      uploaded = await uploadBufferToCloudinary(file.buffer, {
        folder: getBookCloudinaryFolder(bookKey),
        publicId,
        resourceType: "auto",
      });
    } catch (err) {
      throw wrapStorageError(err);
    }
    contentType = file.mimetype || "";
    size = Number(file.size || uploaded.bytes || 0);
  }

  const prevMatches = replaceSlot
    ? await MediaAsset.find({ bookKey, category, index }).lean()
    : [];

  const now = Date.now();
  const created = await MediaAsset.create({
    bookKey,
    category,
    index,
    filename,
    photoId,
    title,
    caption,
    contentType,
    format: uploaded.format || "",
    size,
    secure_url: uploaded.secure_url,
    public_id: uploaded.public_id,
    resource_type: uploaded.resource_type,
    timestamp: now,
    uploadedAt: new Date(now),
  });

  if (prevMatches.length > 0) {
    const assetsToDestroy = prevMatches.filter((m) => m.public_id !== uploaded.public_id);
    if (assetsToDestroy.length > 0) {
      await deleteCloudinaryAssets(assetsToDestroy);
    }
    await MediaAsset.deleteMany({ _id: { $in: prevMatches.map((m) => m._id) } });
  }

  return created.toObject();
}

async function deleteMediaByQuery({ bookKey, category, index, filename, notFoundMessage }) {
  const query = { bookKey, category };
  if (index !== undefined) query.index = index;
  if (filename !== undefined) query.filename = filename;

  const matches = await MediaAsset.find(query).lean();
  if (matches.length === 0) {
    throw new HttpError(404, notFoundMessage);
  }

  await deleteCloudinaryAssets(matches);
  await MediaAsset.deleteMany({ _id: { $in: matches.map((m) => m._id) } });
  return matches;
}

// ---------------------------------------------------------------------------
// Book Memory Image Operations
// ---------------------------------------------------------------------------

export async function listUserImages(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const book = ctx.book;

  const [assets, refreshedBook] = await Promise.all([
    MediaAsset.find({ bookKey, category: "book_image" })
      .sort({ index: 1, filename: 1 })
      .lean(),
    book || Book.findOne({ bookKey }).lean(),
  ]);

  const bookCaptions = mapToPlainObject(refreshedBook?.captions);

  const images = assets.map((asset) => ({
    index: asset.index,
    filename: asset.filename,
    pathname: asset.public_id,
    url: asset.secure_url,
    secure_url: asset.secure_url,
    public_id: asset.public_id,
    resource_type: asset.resource_type,
    downloadUrl: asset.secure_url,
    caption: asset.caption || bookCaptions[String(asset.index)] || "",
    size: asset.size || 0,
    uploadedAt: asset.uploadedAt ? new Date(asset.uploadedAt).toISOString() : null,
  }));

  return {
    username: ctx.inputUsername,
    bookKey,
    folder: `${getBookCloudinaryFolder(bookKey)}/`,
    storage: ctx.mode,
    pageCount: refreshedBook?.bookPageCount ?? null,
    showText: refreshedBook?.bookShowText !== false,
    isLove: Boolean(refreshedBook?.bookIsLove),
    images,
  };
}

export async function saveUserImage({
  rawUsername,
  file,
  directAsset = null,
  indexInput,
  captionInput,
}) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const book = await ensureBookDoc(bookKey);

  const existingImages = await MediaAsset.find({ bookKey, category: "book_image" })
    .select("index")
    .lean();

  let targetIndex;
  if (indexInput !== undefined && indexInput !== null && indexInput !== "") {
    const parsedIdx = Number.parseInt(indexInput, 10);
    if (!Number.isInteger(parsedIdx) || parsedIdx < 0 || parsedIdx > 200) {
      throw new HttpError(400, "Invalid page index. Must be an integer between 0 and 200.");
    }
    targetIndex = parsedIdx;
  } else {
    const maxIdx = existingImages.reduce((max, img) => Math.max(max, img.index), -1);
    targetIndex = maxIdx + 1;
  }

  const bookCaptions = mapToPlainObject(book?.captions);
  const resolvedCaption =
    typeof captionInput === "string"
      ? captionInput.trim().slice(0, 240)
      : bookCaptions[String(targetIndex)] ?? "";

  const saved = await uploadOrRegisterAsset({
    bookKey,
    category: "book_image",
    index: targetIndex,
    file,
    directAsset,
    validateFileFn: validateImageFile,
    buildFilenameFn: (ext) =>
      buildStoredFilename("p", targetIndex, file?.originalname || "photo", ext, "photo"),
    defaultFilename: `p${targetIndex}__${Date.now()}__photo.jpg`,
    caption: resolvedCaption,
  });

  if (typeof captionInput === "string") {
    await Book.updateOne(
      { bookKey },
      { $set: { [`captions.${targetIndex}`]: resolvedCaption } }
    );
  }

  return {
    username: ctx.inputUsername,
    bookKey,
    folder: `${getBookCloudinaryFolder(bookKey)}/`,
    storage: ctx.mode,
    image: {
      index: targetIndex,
      filename: saved.filename,
      pathname: saved.public_id,
      url: saved.secure_url,
      secure_url: saved.secure_url,
      public_id: saved.public_id,
      resource_type: saved.resource_type,
      downloadUrl: saved.secure_url,
      caption: resolvedCaption,
      contentType: saved.contentType,
      size: saved.size,
      uploadedAt: new Date(saved.uploadedAt).toISOString(),
    },
  };
}

export async function updateUserImageCaption({ rawUsername, indexInput, caption }) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const index = Number.parseInt(indexInput, 10);
  if (!Number.isInteger(index) || index < 0 || index > 200) {
    throw new HttpError(400, "Invalid page index.");
  }

  await ensureBookDoc(bookKey);
  const cleanCaption = String(caption ?? "").trim().slice(0, 240);

  await Promise.all([
    Book.updateOne({ bookKey }, { $set: { [`captions.${index}`]: cleanCaption } }),
    MediaAsset.updateMany(
      { bookKey, category: "book_image", index },
      { $set: { caption: cleanCaption } }
    ),
  ]);

  return { username: ctx.inputUsername, bookKey, index, caption: cleanCaption };
}

export async function deleteUserImage({ rawUsername, indexInput }) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const index = Number.parseInt(indexInput, 10);
  if (!Number.isInteger(index) || index < 0 || index > 200) {
    throw new HttpError(400, "Invalid page index.");
  }

  const matches = await deleteMediaByQuery({
    bookKey,
    category: "book_image",
    index,
    notFoundMessage: `No stored image found at page index ${index}.`,
  });

  await Book.updateOne({ bookKey }, { $unset: { [`captions.${index}`]: "" } });

  return {
    username: ctx.inputUsername,
    bookKey,
    deletedIndex: index,
    deletedCount: matches.length,
  };
}

// ---------------------------------------------------------------------------
// Book Audio Operations
// ---------------------------------------------------------------------------

export async function listUserAudio(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;

  const assets = await MediaAsset.find({ bookKey, category: "book_audio" })
    .sort({ index: 1, filename: 1 })
    .lean();

  const audio = assets.map((asset) => ({
    index: asset.index,
    filename: asset.filename,
    pathname: asset.public_id,
    url: asset.secure_url,
    secure_url: asset.secure_url,
    public_id: asset.public_id,
    resource_type: asset.resource_type,
    downloadUrl: asset.secure_url,
    title: asset.title || asset.filename,
    size: asset.size || 0,
    uploadedAt: asset.uploadedAt ? new Date(asset.uploadedAt).toISOString() : null,
  }));

  return {
    username: ctx.inputUsername,
    bookKey,
    folder: `${getBookCloudinaryFolder(bookKey)}/`,
    storage: ctx.mode,
    audio,
  };
}

export async function saveUserAudio({
  rawUsername,
  file = null,
  directAsset = null,
  indexInput = 0,
  titleInput,
}) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  await ensureBookDoc(bookKey);

  let targetIndex = 0;
  if (indexInput !== undefined && indexInput !== null && indexInput !== "") {
    const parsedIdx = Number.parseInt(indexInput, 10);
    if (!Number.isInteger(parsedIdx) || parsedIdx < 0 || parsedIdx > 50) {
      throw new HttpError(400, "Invalid audio index. Must be an integer between 0 and 50.");
    }
    targetIndex = parsedIdx;
  }

  const cleanTitle = String(
    titleInput || file?.originalname || directAsset?.filename || "Background Audio"
  )
    .trim()
    .slice(0, 120);

  const saved = await uploadOrRegisterAsset({
    bookKey,
    category: "book_audio",
    index: targetIndex,
    file,
    directAsset,
    validateFileFn: validateAudioFile,
    buildFilenameFn: (ext) =>
      buildStoredFilename(
        "a",
        targetIndex,
        file?.originalname || directAsset?.filename || "audio",
        ext,
        "audio"
      ),
    defaultFilename: `a${targetIndex}__${Date.now()}__audio.mp3`,
    title: cleanTitle,
  });

  return {
    username: ctx.inputUsername,
    bookKey,
    folder: `${getBookCloudinaryFolder(bookKey)}/`,
    storage: ctx.mode,
    audio: {
      index: targetIndex,
      filename: saved.filename,
      pathname: saved.public_id,
      url: saved.secure_url,
      secure_url: saved.secure_url,
      public_id: saved.public_id,
      resource_type: saved.resource_type,
      downloadUrl: saved.secure_url,
      title: cleanTitle,
      contentType: saved.contentType,
      size: saved.size,
      uploadedAt: new Date(saved.uploadedAt).toISOString(),
    },
  };
}

export async function deleteUserAudio({ rawUsername, indexInput = 0 }) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const index = Number.parseInt(indexInput, 10);
  if (!Number.isInteger(index) || index < 0 || index > 50) {
    throw new HttpError(400, "Invalid audio index.");
  }

  const matches = await deleteMediaByQuery({
    bookKey,
    category: "book_audio",
    index,
    notFoundMessage: `No stored audio found at index ${index}.`,
  });

  return {
    username: ctx.inputUsername,
    bookKey,
    deletedIndex: index,
    deletedCount: matches.length,
  };
}

// ---------------------------------------------------------------------------
// Personalize & Book Settings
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
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const book = ctx.book || (await Book.findOne({ bookKey }).lean());

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: ctx.mode,
    name: book?.name || book?.normalUsername || bookKey,
    personalize: book?.personalize || null,
  };
}

export async function saveUserPersonalize({ rawUsername, data }) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const book = await ensureBookDoc(bookKey);
  const clean = normalizePersonalizePayload(data);

  const mergedPersonalize = {
    ...(book?.personalize || {}),
    ...clean,
  };
  const nextName = clean.name || book?.name || book?.normalUsername || bookKey;

  await Book.updateOne(
    { bookKey },
    { $set: { name: nextName, personalize: mergedPersonalize } }
  );

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: ctx.mode,
    name: nextName,
    personalize: mergedPersonalize,
  };
}

export async function saveBookSettings({ rawUsername, pageCount, showText, isLove }) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const book = await ensureBookDoc(bookKey);

  const updateFields = {};
  let resolvedPageCount = book?.bookPageCount ?? 18;

  if (pageCount !== undefined && pageCount !== null) {
    const parsed = Number.parseInt(pageCount, 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 50) {
      throw new HttpError(400, "Page count must be between 1 and 50.");
    }
    updateFields.bookPageCount = parsed;
    resolvedPageCount = parsed;
  }

  if (typeof showText === "boolean") {
    updateFields.bookShowText = showText;
  }

  if (typeof isLove === "boolean") {
    updateFields.bookIsLove = isLove;
  }

  const updated =
    Object.keys(updateFields).length > 0
      ? await Book.findOneAndUpdate(
          { bookKey },
          { $set: updateFields },
          { new: true }
        ).lean()
      : book;

  return {
    username: ctx.inputUsername,
    bookKey,
    pageCount: resolvedPageCount,
    showText: updated?.bookShowText !== false,
    isLove: Boolean(updated?.bookIsLove),
  };
}

// ---------------------------------------------------------------------------
// Single-Slot Section Audio Helper (Arrow, Hearts, Gallery, Special Note)
// ---------------------------------------------------------------------------

async function saveSectionAudio({
  rawUsername,
  file = null,
  directAsset = null,
  titleInput,
  filePrefix,
  category,
  defaultTitle,
}) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  await ensureBookDoc(bookKey);

  const cleanTitle = String(
    titleInput || file?.originalname || directAsset?.filename || defaultTitle
  )
    .trim()
    .slice(0, 120);

  const saved = await uploadOrRegisterAsset({
    bookKey,
    category,
    index: 0,
    file,
    directAsset,
    validateFileFn: validateAudioFile,
    buildFilenameFn: (ext) => {
      const safeName = sanitizeBaseName(
        file?.originalname || directAsset?.filename,
        "audio"
      );
      return `${filePrefix}${Date.now()}__${safeName}.${ext}`;
    },
    defaultFilename: `${filePrefix}${Date.now()}__audio.mp3`,
    title: cleanTitle,
  });

  return {
    username: ctx.inputUsername,
    bookKey,
    audioUrl: saved.secure_url,
    audioTitle: cleanTitle,
    public_id: saved.public_id,
    resource_type: saved.resource_type,
  };
}

async function deleteSectionAudio({ rawUsername, category }) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;

  const existing = await MediaAsset.find({ bookKey, category }).lean();
  if (existing.length > 0) {
    await deleteCloudinaryAssets(existing);
    await MediaAsset.deleteMany({ _id: { $in: existing.map((m) => m._id) } });
  }

  return { username: ctx.inputUsername, bookKey, deleted: true };
}

// ---------------------------------------------------------------------------
// Arrow Heart Hit Media (custom heart-shaped image + hit audio)
// ---------------------------------------------------------------------------

export async function getArrowMedia(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;

  const [imgAsset, audAsset] = await Promise.all([
    MediaAsset.findOne({ bookKey, category: "arrow_image" }).lean(),
    MediaAsset.findOne({ bookKey, category: "arrow_audio" }).lean(),
  ]);

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: ctx.mode,
    imageUrl: imgAsset?.secure_url || null,
    audioUrl: audAsset?.secure_url || null,
    audioTitle: audAsset?.title || null,
  };
}

export async function saveArrowImage({ rawUsername, file, directAsset = null }) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  await ensureBookDoc(bookKey);

  const saved = await uploadOrRegisterAsset({
    bookKey,
    category: "arrow_image",
    index: 0,
    file,
    directAsset,
    validateFileFn: validateImageFile,
    buildFilenameFn: (ext) => {
      const safeName = sanitizeBaseName(file?.originalname || directAsset?.filename, "heart");
      return `arrow-img__${Date.now()}__${safeName}.${ext}`;
    },
    defaultFilename: `arrow-img__${Date.now()}__heart.png`,
  });

  return {
    username: ctx.inputUsername,
    bookKey,
    imageUrl: saved.secure_url,
    public_id: saved.public_id,
    resource_type: saved.resource_type,
  };
}

export async function deleteArrowImage(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;

  const existing = await MediaAsset.find({ bookKey, category: "arrow_image" }).lean();
  if (existing.length > 0) {
    await deleteCloudinaryAssets(existing);
    await MediaAsset.deleteMany({ _id: { $in: existing.map((m) => m._id) } });
  }

  return { username: ctx.inputUsername, bookKey, deleted: true };
}

export function saveArrowAudio(opts) {
  return saveSectionAudio({
    ...opts,
    filePrefix: "arrow-aud__",
    category: "arrow_audio",
    defaultTitle: "Arrow Sound",
  });
}

export function deleteArrowAudio(rawUsername) {
  return deleteSectionAudio({
    rawUsername,
    category: "arrow_audio",
  });
}

// ---------------------------------------------------------------------------
// "You Are My Little Hearts" Screen Media
// ---------------------------------------------------------------------------

export async function getHeartsMedia(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;

  const [imgAssets, audAsset] = await Promise.all([
    MediaAsset.find({ bookKey, category: "hearts_image" })
      .sort({ index: 1, filename: 1 })
      .lean(),
    MediaAsset.findOne({ bookKey, category: "hearts_audio" }).lean(),
  ]);

  const images = imgAssets.map((asset) => ({
    index: asset.index,
    filename: asset.filename,
    url: asset.secure_url,
    secure_url: asset.secure_url,
    public_id: asset.public_id,
    resource_type: asset.resource_type,
    caption: asset.caption || "",
    uploadedAt: asset.uploadedAt ? new Date(asset.uploadedAt).toISOString() : null,
  }));

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: ctx.mode,
    images,
    audioUrl: audAsset?.secure_url || null,
    audioTitle: audAsset?.title || null,
  };
}

export async function saveHeartsImage({
  rawUsername,
  file,
  directAsset = null,
  indexInput,
  captionInput,
}) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  await ensureBookDoc(bookKey);

  const existing = await MediaAsset.find({ bookKey, category: "hearts_image" })
    .select("index")
    .lean();

  let targetIndex;
  if (indexInput !== undefined && indexInput !== null && indexInput !== "") {
    const parsedIdx = Number.parseInt(indexInput, 10);
    if (!Number.isInteger(parsedIdx) || parsedIdx < 0 || parsedIdx > 30) {
      throw new HttpError(400, "Invalid heart image index.");
    }
    targetIndex = parsedIdx;
  } else {
    const maxIdx = existing.reduce((m, img) => Math.max(m, img.index), -1);
    targetIndex = maxIdx + 1;
  }

  const caption =
    typeof captionInput === "string" ? captionInput.trim().slice(0, 120) : "";

  const saved = await uploadOrRegisterAsset({
    bookKey,
    category: "hearts_image",
    index: targetIndex,
    file,
    directAsset,
    validateFileFn: validateImageFile,
    buildFilenameFn: (ext) => {
      const safeName = sanitizeBaseName(
        file?.originalname || directAsset?.filename,
        "little-heart"
      );
      return `hearts-img__${targetIndex}__${Date.now()}__${safeName}.${ext}`;
    },
    defaultFilename: `hearts-img__${targetIndex}__${Date.now()}__little-heart.jpg`,
    caption,
  });

  return {
    username: ctx.inputUsername,
    bookKey,
    image: {
      index: targetIndex,
      filename: saved.filename,
      url: saved.secure_url,
      secure_url: saved.secure_url,
      public_id: saved.public_id,
      resource_type: saved.resource_type,
      caption,
    },
  };
}

export async function deleteHeartsImage({ rawUsername, indexInput }) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const index = Number.parseInt(indexInput, 10);
  if (!Number.isInteger(index) || index < 0 || index > 30) {
    throw new HttpError(400, "Invalid heart image index.");
  }

  await deleteMediaByQuery({
    bookKey,
    category: "hearts_image",
    index,
    notFoundMessage: `No little heart image found at index ${index}.`,
  });

  return { username: ctx.inputUsername, bookKey, deletedIndex: index };
}

export function saveHeartsAudio(opts) {
  return saveSectionAudio({
    ...opts,
    filePrefix: "hearts-aud__",
    category: "hearts_audio",
    defaultTitle: "Little Hearts Song",
  });
}

export function deleteHeartsAudio(rawUsername) {
  return deleteSectionAudio({
    rawUsername,
    category: "hearts_audio",
  });
}

// ---------------------------------------------------------------------------
// Gallery (before Finale) & Special Note (after Finale) Media
// ---------------------------------------------------------------------------

export async function getGalleryMedia(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;

  const [imgAssets, audAsset] = await Promise.all([
    MediaAsset.find({ bookKey, category: "gallery_image" })
      .sort({ index: 1, filename: 1 })
      .lean(),
    MediaAsset.findOne({ bookKey, category: "gallery_audio" }).lean(),
  ]);

  const images = imgAssets.map((asset) => ({
    index: asset.index,
    filename: asset.filename,
    url: asset.secure_url,
    secure_url: asset.secure_url,
    public_id: asset.public_id,
    resource_type: asset.resource_type,
    caption: asset.caption || "",
    uploadedAt: asset.uploadedAt ? new Date(asset.uploadedAt).toISOString() : null,
  }));

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: ctx.mode,
    images,
    audioUrl: audAsset?.secure_url || null,
    audioTitle: audAsset?.title || null,
  };
}

export async function saveGalleryImage({
  rawUsername,
  file,
  directAsset = null,
  indexInput,
  captionInput,
}) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  await ensureBookDoc(bookKey);

  const existing = await MediaAsset.find({ bookKey, category: "gallery_image" })
    .select("index")
    .lean();

  let targetIndex;
  if (indexInput !== undefined && indexInput !== null && indexInput !== "") {
    const parsedIdx = Number.parseInt(indexInput, 10);
    if (!Number.isInteger(parsedIdx) || parsedIdx < 0 || parsedIdx > 50) {
      throw new HttpError(400, "Invalid gallery image index.");
    }
    targetIndex = parsedIdx;
  } else {
    const maxIdx = existing.reduce((m, img) => Math.max(m, img.index), -1);
    targetIndex = maxIdx + 1;
  }

  const caption =
    typeof captionInput === "string" ? captionInput.trim().slice(0, 140) : "";

  const saved = await uploadOrRegisterAsset({
    bookKey,
    category: "gallery_image",
    index: targetIndex,
    file,
    directAsset,
    validateFileFn: validateImageFile,
    buildFilenameFn: (ext) => {
      const safeName = sanitizeBaseName(
        file?.originalname || directAsset?.filename,
        "gallery"
      );
      return `gallery-img__${targetIndex}__${Date.now()}__${safeName}.${ext}`;
    },
    defaultFilename: `gallery-img__${targetIndex}__${Date.now()}__gallery.jpg`,
    caption,
  });

  return {
    username: ctx.inputUsername,
    bookKey,
    image: {
      index: targetIndex,
      filename: saved.filename,
      url: saved.secure_url,
      secure_url: saved.secure_url,
      public_id: saved.public_id,
      resource_type: saved.resource_type,
      caption,
    },
  };
}

export async function deleteGalleryImage({ rawUsername, indexInput }) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const index = Number.parseInt(indexInput, 10);
  if (!Number.isInteger(index) || index < 0 || index > 50) {
    throw new HttpError(400, "Invalid gallery image index.");
  }

  await deleteMediaByQuery({
    bookKey,
    category: "gallery_image",
    index,
    notFoundMessage: `No gallery image found at index ${index}.`,
  });

  return { username: ctx.inputUsername, bookKey, deletedIndex: index };
}

export function saveGalleryAudio(opts) {
  return saveSectionAudio({
    ...opts,
    filePrefix: "gallery-aud__",
    category: "gallery_audio",
    defaultTitle: "Gallery Music",
  });
}

export function deleteGalleryAudio(rawUsername) {
  return deleteSectionAudio({
    rawUsername,
    category: "gallery_audio",
  });
}

export async function getSpecialNoteMedia(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;

  const audAsset = await MediaAsset.findOne({
    bookKey,
    category: "special_note_audio",
  }).lean();

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: ctx.mode,
    audioUrl: audAsset?.secure_url || null,
    audioTitle: audAsset?.title || null,
  };
}

export function saveSpecialNoteAudio(opts) {
  return saveSectionAudio({
    ...opts,
    filePrefix: "special-aud__",
    category: "special_note_audio",
    defaultTitle: "Special Note Audio",
  });
}

export function deleteSpecialNoteAudio(rawUsername) {
  return deleteSectionAudio({
    rawUsername,
    category: "special_note_audio",
  });
}

// ---------------------------------------------------------------------------
// Ending Video (supports server upload + direct signed Cloudinary upload)
// ---------------------------------------------------------------------------

export async function getBookVideo(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;

  const vidAsset = await MediaAsset.findOne({
    bookKey,
    category: "book_video",
  }).lean();

  return {
    username: ctx.inputUsername,
    bookKey,
    storage: ctx.mode,
    videoUrl: vidAsset?.secure_url || null,
    videoTitle: vidAsset?.title || null,
    public_id: vidAsset?.public_id || null,
    resource_type: vidAsset?.resource_type || null,
  };
}

export async function saveBookVideo({
  rawUsername,
  file = null,
  directAsset = null,
  titleInput,
}) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  await ensureBookDoc(bookKey);

  const cleanTitle = String(
    titleInput || file?.originalname || directAsset?.filename || "Surprise Video"
  )
    .trim()
    .slice(0, 120);

  const saved = await uploadOrRegisterAsset({
    bookKey,
    category: "book_video",
    index: 0,
    file,
    directAsset,
    validateFileFn: validateVideoFile,
    buildFilenameFn: (ext) => {
      const safeName = sanitizeBaseName(
        file?.originalname || directAsset?.filename,
        "ending-video"
      );
      return `ending-vid__${Date.now()}__${safeName}.${ext}`;
    },
    defaultFilename: `ending-vid__${Date.now()}__ending-video.mp4`,
    title: cleanTitle,
  });

  return {
    username: ctx.inputUsername,
    bookKey,
    videoUrl: saved.secure_url,
    videoTitle: cleanTitle,
    public_id: saved.public_id,
    resource_type: saved.resource_type,
  };
}

export async function deleteBookVideo(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;

  const existing = await MediaAsset.find({ bookKey, category: "book_video" }).lean();
  if (existing.length > 0) {
    await deleteCloudinaryAssets(existing);
    await MediaAsset.deleteMany({ _id: { $in: existing.map((m) => m._id) } });
  }

  return { username: ctx.inputUsername, bookKey, deleted: true };
}

// ---------------------------------------------------------------------------
// Candle-Blowing Wish Photos & Unique Share Route
// ---------------------------------------------------------------------------

async function collectWishPhotosForBook(bookKey) {
  const assets = await MediaAsset.find({ bookKey, category: "wish_photo" })
    .sort({ timestamp: -1, filename: -1 })
    .lean();

  return assets.map((asset) => {
    const parsed = parseWishPhotoFilename(asset.filename);
    return {
      id: asset.photoId || parsed?.id || String(asset._id),
      filename: asset.filename,
      url: asset.secure_url,
      secure_url: asset.secure_url,
      public_id: asset.public_id,
      resource_type: asset.resource_type,
      caption: asset.caption || "",
      createdAt: asset.uploadedAt
        ? new Date(asset.uploadedAt).toISOString()
        : new Date(asset.timestamp || Date.now()).toISOString(),
      timestamp: asset.timestamp || parsed?.timestamp || Date.now(),
    };
  });
}

export async function listWishPhotos(rawUsername) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const book = await ensureBookDoc(bookKey);

  const photos = await collectWishPhotosForBook(bookKey);
  const name = book?.name || book?.normalUsername || bookKey;
  const normalUsername = book?.normalUsername || bookKey;

  return {
    username: ctx.inputUsername,
    bookKey,
    name,
    normalUsername,
    shareId: book.wishShareId,
    sharePath: `/wishes/${book.wishShareId}`,
    photos,
    count: photos.length,
  };
}

export async function saveWishPhoto({ rawUsername, file, directAsset = null, captionInput }) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const book = await ensureBookDoc(bookKey);

  const now = Date.now();
  const id = crypto.randomBytes(3).toString("hex");
  const createdAt = new Date(now).toISOString();
  const caption =
    typeof captionInput === "string" && captionInput.trim()
      ? captionInput.trim().slice(0, 140)
      : `Wish made, ${book?.name || book?.normalUsername || bookKey}!`;

  const saved = await uploadOrRegisterAsset({
    bookKey,
    category: "wish_photo",
    index: now,
    file,
    directAsset,
    validateFileFn: validateImageFile,
    buildFilenameFn: (ext) => `wish-photo__${now}__${id}.${ext}`,
    defaultFilename: `wish-photo__${now}__${id}.jpg`,
    caption,
    photoId: id,
    replaceSlot: false,
  });

  return {
    username: ctx.inputUsername,
    bookKey,
    shareId: book.wishShareId,
    sharePath: `/wishes/${book.wishShareId}`,
    photo: {
      id,
      filename: saved.filename,
      url: saved.secure_url,
      secure_url: saved.secure_url,
      public_id: saved.public_id,
      resource_type: saved.resource_type,
      caption,
      createdAt,
      timestamp: saved.timestamp || now,
    },
  };
}

export async function deleteWishPhoto({ rawUsername, filenameInput }) {
  const ctx = await resolveBookContext(rawUsername);
  const bookKey = ctx.bookKey || ctx.inputUsername;
  const filename = String(filenameInput || "").trim();

  if (!parseWishPhotoFilename(filename)) {
    throw new HttpError(400, "Invalid wish photo filename.");
  }

  await deleteMediaByQuery({
    bookKey,
    category: "wish_photo",
    filename,
    notFoundMessage: "Wish photo not found.",
  });

  return { deleted: true, bookKey, filename };
}

export async function getWishPhotosByShareId(rawShareId) {
  await assertStorageReady();
  const shareId = parseWishShareId(rawShareId);

  const book = await Book.findOne({ wishShareId: shareId }).lean();
  if (!book) {
    throw new HttpError(404, "Shared wish photo gallery not found.");
  }

  const photos = await collectWishPhotosForBook(book.bookKey);
  return {
    shareId,
    sharePath: `/wishes/${shareId}`,
    bookKey: book.bookKey,
    name: book.name || book.normalUsername || book.bookKey,
    normalUsername: book.normalUsername || book.bookKey,
    photos,
    count: photos.length,
  };
}
