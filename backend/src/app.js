import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import { connectToDatabase } from "./lib/mongodb.js";
import { verifyCloudinaryCredentials } from "./lib/cloudinary.js";
import {
  MAX_FILE_SIZE_BYTES,
  HttpError,
  getStorageMode,
  createSignedUploadToken,
  listUsers,
  checkUser,
  createUser,
  updateUser,
  deleteUser,
  listUserImages,
  saveUserImage,
  updateUserImageCaption,
  deleteUserImage,
  listUserAudio,
  saveUserAudio,
  deleteUserAudio,
  getUserPersonalize,
  saveUserPersonalize,
  saveBookSettings,
  getArrowMedia,
  saveArrowImage,
  deleteArrowImage,
  saveArrowAudio,
  deleteArrowAudio,
  getHeartsMedia,
  saveHeartsImage,
  deleteHeartsImage,
  saveHeartsAudio,
  deleteHeartsAudio,
  getGalleryMedia,
  saveGalleryImage,
  deleteGalleryImage,
  saveGalleryAudio,
  deleteGalleryAudio,
  getSpecialNoteMedia,
  saveSpecialNoteAudio,
  deleteSpecialNoteAudio,
  getBookVideo,
  saveBookVideo,
  deleteBookVideo,
  listWishPhotos,
  saveWishPhoto,
  deleteWishPhoto,
  getWishPhotosByShareId,
} from "./storage.js";

const app = express();

const rawOrigins = (process.env.ALLOWED_ORIGINS || "*").trim();
const corsOptions =
  rawOrigins === "*"
    ? { origin: "*" }
    : {
        origin: rawOrigins
          .split(",")
          .map((o) => o.trim())
          .filter(Boolean),
      };

app.use(cors(corsOptions));
app.use(express.json({ limit: "1mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
});

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

function extractDirectAsset(body) {
  if (body && (body.secure_url || body.url) && body.public_id) {
    return body;
  }
  return null;
}

// Root & Health Check
app.get("/", (_req, res) => {
  res.json({
    service: "birthday-book-backend",
    status: "ok",
    storage: getStorageMode(),
    endpoints: {
      health: "GET /api/health",
      uploadSignature: "POST /api/books/:username/upload-signature",
      cloudinarySignature: "POST /api/cloudinary/signature",
      users: "GET /api/users",
      checkUser: "GET /api/users/:username",
      createUser: "POST /api/users",
      updateUser: "PATCH /api/users/:username",
      deleteUser: "DELETE /api/users/:username",
      listImages: "GET /api/books/:username/images",
      uploadImage: "POST /api/books/:username/images",
      updateCaption: "PATCH /api/books/:username/images/:index",
      deleteImage: "DELETE /api/books/:username/images/:index",
      listAudio: "GET /api/books/:username/audio",
      uploadAudio: "POST /api/books/:username/audio",
      deleteAudio: "DELETE /api/books/:username/audio/:index",
      getPersonalize: "GET /api/books/:username/personalize",
      savePersonalize: "PUT /api/books/:username/personalize",
      getVideo: "GET /api/books/:username/video",
      uploadVideo: "POST /api/books/:username/video",
      deleteVideo: "DELETE /api/books/:username/video",
    },
  });
});

app.get(
  "/api/health",
  asyncHandler(async (req, res) => {
    const storage = getStorageMode();
    const shouldVerify = req.query?.verify === "1" || req.query?.verify === "true";

    if (!shouldVerify || storage === "misconfigured") {
      return res.status(storage === "misconfigured" ? 503 : 200).json({
        ok: storage !== "misconfigured",
        storage,
        timestamp: new Date().toISOString(),
      });
    }

    const checks = { mongodb: false, cloudinary: false };
    let error = null;

    try {
      await connectToDatabase();
      checks.mongodb = true;
    } catch (err) {
      error = `MongoDB: ${err?.message || "connection failed"}`;
    }

    try {
      const ping = await verifyCloudinaryCredentials();
      checks.cloudinary = Boolean(ping?.ok);
    } catch (err) {
      const msg = `Cloudinary: ${err?.message || "authentication failed"}`;
      error = error ? `${error}; ${msg}` : msg;
    }

    const ok = checks.mongodb && checks.cloudinary;
    return res.status(ok ? 200 : 503).json({
      ok,
      storage,
      checks,
      ...(error ? { error } : {}),
      timestamp: new Date().toISOString(),
    });
  })
);

// Signed Cloudinary Direct Upload Endpoints (bypasses Vercel 4.5 MB limit for heavy audio/video)
app.post(
  "/api/books/:username/upload-signature",
  asyncHandler(async (req, res) => {
    const result = await createSignedUploadToken({
      rawUsername: req.params.username,
      category: req.body?.category,
      filename: req.body?.filename,
    });
    res.json(result);
  })
);

app.post(
  "/api/cloudinary/signature",
  asyncHandler(async (req, res) => {
    const result = await createSignedUploadToken({
      rawUsername: req.body?.username,
      category: req.body?.category,
      filename: req.body?.filename,
    });
    res.json(result);
  })
);

// List all user records
app.get(
  "/api/users",
  asyncHandler(async (_req, res) => {
    const result = await listUsers();
    res.json(result);
  })
);

// Check if a username (admin or normal) exists and return its role + bookKey
app.get(
  "/api/users/:username",
  asyncHandler(async (req, res) => {
    const result = await checkUser(req.params.username);
    if (!result.exists) {
      return res.status(404).json({
        exists: false,
        username: result.username,
        error: `User '@${result.username}' not found.`,
      });
    }
    res.json(result);
  })
);

// Create a new user pair (adminUsername + normalUsername)
app.post(
  "/api/users",
  asyncHandler(async (req, res) => {
    const result = await createUser({
      rawAdminUsername: req.body?.adminUsername,
      rawNormalUsername: req.body?.normalUsername,
      name: req.body?.name,
    });
    res.status(201).json(result);
  })
);

// Edit an existing user pair (adminUsername, normalUsername, name)
app.patch(
  "/api/users/:username",
  asyncHandler(async (req, res) => {
    const result = await updateUser({
      rawTargetUsername: req.params.username,
      rawAdminUsername: req.body?.adminUsername,
      rawNormalUsername: req.body?.normalUsername,
      name: req.body?.name,
    });
    res.json(result);
  })
);

// Delete a user record and all stored media
app.delete(
  "/api/users/:username",
  asyncHandler(async (req, res) => {
    const result = await deleteUser(req.params.username);
    res.json(result);
  })
);

// Images
app.get(
  "/api/books/:username/images",
  asyncHandler(async (req, res) => {
    const result = await listUserImages(req.params.username);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/images",
  upload.single("image"),
  asyncHandler(async (req, res) => {
    const result = await saveUserImage({
      rawUsername: req.params.username,
      file: req.file,
      directAsset: extractDirectAsset(req.body),
      indexInput: req.body?.index ?? req.query?.index,
      captionInput: req.body?.caption,
    });
    res.status(201).json(result);
  })
);

app.patch(
  "/api/books/:username/images/:index",
  asyncHandler(async (req, res) => {
    const result = await updateUserImageCaption({
      rawUsername: req.params.username,
      indexInput: req.params.index,
      caption: req.body?.caption,
    });
    res.json(result);
  })
);

app.delete(
  "/api/books/:username/images/:index",
  asyncHandler(async (req, res) => {
    const result = await deleteUserImage({
      rawUsername: req.params.username,
      indexInput: req.params.index,
    });
    res.json(result);
  })
);

// Audio
app.get(
  "/api/books/:username/audio",
  asyncHandler(async (req, res) => {
    const result = await listUserAudio(req.params.username);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/audio",
  upload.single("audio"),
  asyncHandler(async (req, res) => {
    const result = await saveUserAudio({
      rawUsername: req.params.username,
      file: req.file,
      directAsset: extractDirectAsset(req.body),
      indexInput: req.body?.index ?? req.query?.index ?? 0,
      titleInput: req.body?.title,
    });
    res.status(201).json(result);
  })
);

app.delete(
  "/api/books/:username/audio/:index",
  asyncHandler(async (req, res) => {
    const result = await deleteUserAudio({
      rawUsername: req.params.username,
      indexInput: req.params.index,
    });
    res.json(result);
  })
);

// Personalize form data
app.get(
  "/api/books/:username/personalize",
  asyncHandler(async (req, res) => {
    const result = await getUserPersonalize(req.params.username);
    res.json(result);
  })
);

app.put(
  "/api/books/:username/personalize",
  asyncHandler(async (req, res) => {
    const result = await saveUserPersonalize({
      rawUsername: req.params.username,
      data: req.body,
    });
    res.json(result);
  })
);

app.patch(
  "/api/books/:username/personalize",
  asyncHandler(async (req, res) => {
    const result = await saveUserPersonalize({
      rawUsername: req.params.username,
      data: req.body,
    });
    res.json(result);
  })
);

// Book settings (pageCount, showText, isLove)
app.put(
  "/api/books/:username/book-settings",
  asyncHandler(async (req, res) => {
    const result = await saveBookSettings({
      rawUsername: req.params.username,
      pageCount: req.body?.pageCount,
      showText: req.body?.showText,
      isLove: req.body?.isLove,
    });
    res.json(result);
  })
);

// Arrow Heart Hit media (custom heart-shaped image + hit audio)
app.get(
  "/api/books/:username/arrow",
  asyncHandler(async (req, res) => {
    const result = await getArrowMedia(req.params.username);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/arrow/image",
  upload.single("image"),
  asyncHandler(async (req, res) => {
    const result = await saveArrowImage({
      rawUsername: req.params.username,
      file: req.file,
      directAsset: extractDirectAsset(req.body),
    });
    res.status(201).json(result);
  })
);

app.delete(
  "/api/books/:username/arrow/image",
  asyncHandler(async (req, res) => {
    const result = await deleteArrowImage(req.params.username);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/arrow/audio",
  upload.single("audio"),
  asyncHandler(async (req, res) => {
    const result = await saveArrowAudio({
      rawUsername: req.params.username,
      file: req.file,
      directAsset: extractDirectAsset(req.body),
      titleInput: req.body?.title,
    });
    res.status(201).json(result);
  })
);

app.delete(
  "/api/books/:username/arrow/audio",
  asyncHandler(async (req, res) => {
    const result = await deleteArrowAudio(req.params.username);
    res.json(result);
  })
);

// "You Are My Little Hearts" screen media (images + song)
app.get(
  "/api/books/:username/hearts",
  asyncHandler(async (req, res) => {
    const result = await getHeartsMedia(req.params.username);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/hearts/images",
  upload.single("image"),
  asyncHandler(async (req, res) => {
    const result = await saveHeartsImage({
      rawUsername: req.params.username,
      file: req.file,
      directAsset: extractDirectAsset(req.body),
      indexInput: req.body?.index ?? req.query?.index,
      captionInput: req.body?.caption,
    });
    res.status(201).json(result);
  })
);

app.delete(
  "/api/books/:username/hearts/images/:index",
  asyncHandler(async (req, res) => {
    const result = await deleteHeartsImage({
      rawUsername: req.params.username,
      indexInput: req.params.index,
    });
    res.json(result);
  })
);

app.post(
  "/api/books/:username/hearts/audio",
  upload.single("audio"),
  asyncHandler(async (req, res) => {
    const result = await saveHeartsAudio({
      rawUsername: req.params.username,
      file: req.file,
      directAsset: extractDirectAsset(req.body),
      titleInput: req.body?.title,
    });
    res.status(201).json(result);
  })
);

app.delete(
  "/api/books/:username/hearts/audio",
  asyncHandler(async (req, res) => {
    const result = await deleteHeartsAudio(req.params.username);
    res.json(result);
  })
);

// Gallery (before Finale) media (images + music)
app.get(
  "/api/books/:username/gallery",
  asyncHandler(async (req, res) => {
    const result = await getGalleryMedia(req.params.username);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/gallery/images",
  upload.single("image"),
  asyncHandler(async (req, res) => {
    const result = await saveGalleryImage({
      rawUsername: req.params.username,
      file: req.file,
      directAsset: extractDirectAsset(req.body),
      indexInput: req.body?.index ?? req.query?.index,
      captionInput: req.body?.caption,
    });
    res.status(201).json(result);
  })
);

app.delete(
  "/api/books/:username/gallery/images/:index",
  asyncHandler(async (req, res) => {
    const result = await deleteGalleryImage({
      rawUsername: req.params.username,
      indexInput: req.params.index,
    });
    res.json(result);
  })
);

app.post(
  "/api/books/:username/gallery/audio",
  upload.single("audio"),
  asyncHandler(async (req, res) => {
    const result = await saveGalleryAudio({
      rawUsername: req.params.username,
      file: req.file,
      directAsset: extractDirectAsset(req.body),
      titleInput: req.body?.title,
    });
    res.status(201).json(result);
  })
);

app.delete(
  "/api/books/:username/gallery/audio",
  asyncHandler(async (req, res) => {
    const result = await deleteGalleryAudio(req.params.username);
    res.json(result);
  })
);

// Special Note (at the very end) audio
app.get(
  "/api/books/:username/special-note",
  asyncHandler(async (req, res) => {
    const result = await getSpecialNoteMedia(req.params.username);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/special-note/audio",
  upload.single("audio"),
  asyncHandler(async (req, res) => {
    const result = await saveSpecialNoteAudio({
      rawUsername: req.params.username,
      file: req.file,
      directAsset: extractDirectAsset(req.body),
      titleInput: req.body?.title,
    });
    res.status(201).json(result);
  })
);

app.delete(
  "/api/books/:username/special-note/audio",
  asyncHandler(async (req, res) => {
    const result = await deleteSpecialNoteAudio(req.params.username);
    res.json(result);
  })
);

// Ending Video (at the very end)
app.get(
  "/api/books/:username/video",
  asyncHandler(async (req, res) => {
    const result = await getBookVideo(req.params.username);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/video",
  upload.single("video"),
  asyncHandler(async (req, res) => {
    const result = await saveBookVideo({
      rawUsername: req.params.username,
      file: req.file,
      directAsset: extractDirectAsset(req.body),
      titleInput: req.body?.title,
    });
    res.status(201).json(result);
  })
);

app.post(
  "/api/books/:username/video/complete",
  asyncHandler(async (req, res) => {
    const result = await saveBookVideo({
      rawUsername: req.params.username,
      directAsset: req.body,
      titleInput: req.body?.title,
    });
    res.status(201).json(result);
  })
);

app.delete(
  "/api/books/:username/video",
  asyncHandler(async (req, res) => {
    const result = await deleteBookVideo(req.params.username);
    res.json(result);
  })
);

// Candle-blowing wish photos (capture, list, delete, and unique public share route)
app.get(
  "/api/books/:username/wish-photos",
  asyncHandler(async (req, res) => {
    const result = await listWishPhotos(req.params.username);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/wish-photos",
  upload.single("image"),
  asyncHandler(async (req, res) => {
    const result = await saveWishPhoto({
      rawUsername: req.params.username,
      file: req.file,
      directAsset: extractDirectAsset(req.body),
      captionInput: req.body?.caption,
    });
    res.status(201).json(result);
  })
);

app.delete(
  "/api/books/:username/wish-photos/:filename",
  asyncHandler(async (req, res) => {
    const result = await deleteWishPhoto({
      rawUsername: req.params.username,
      filenameInput: req.params.filename,
    });
    res.json(result);
  })
);

app.get(
  "/api/wish-photos/share/:shareId",
  asyncHandler(async (req, res) => {
    const result = await getWishPhotosByShareId(req.params.shareId);
    res.json(result);
  })
);

// 404 fallback
app.use((req, res) => {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Centralized error handler
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? `File too large. Maximum allowed size is ${Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB.`
        : err.message;
    return res.status(status).json({ error: message });
  }

  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }

  if (err?.name === "ValidationError" || err?.name === "CastError") {
    return res.status(400).json({ error: err.message });
  }

  if (err?.code === 11000) {
    return res.status(409).json({ error: "Duplicate record conflict in database." });
  }

  console.error("[backend error]", err);
  return res.status(500).json({
    error: err?.message || "Internal server error",
  });
});

export default app;
