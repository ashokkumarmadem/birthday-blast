import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import {
  LOCAL_UPLOADS_DIR,
  MAX_FILE_SIZE_BYTES,
  HttpError,
  getStorageMode,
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
  createBookVideoClientToken,
  completeBookVideoUpload,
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

if (getStorageMode() === "local-fs") {
  app.use("/uploads", express.static(LOCAL_UPLOADS_DIR));
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
});

function getRequestBaseUrl(req) {
  const proto = req.headers["x-forwarded-proto"] || req.protocol || "http";
  const host = req.headers["x-forwarded-host"] || req.get("host");
  return host ? `${proto}://${host}` : "";
}

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// Root & Health Check
app.get("/", (_req, res) => {
  res.json({
    service: "birthday-book-backend",
    status: "ok",
    storage: getStorageMode(),
    endpoints: {
      health: "GET /api/health",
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
    },
  });
});

app.get("/api/health", (_req, res) => {
  const storage = getStorageMode();
  res.status(storage === "misconfigured" ? 503 : 200).json({
    ok: storage !== "misconfigured",
    storage,
    timestamp: new Date().toISOString(),
  });
});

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

// Delete a user record and all stored images/audio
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
    const baseUrl = getRequestBaseUrl(req);
    const result = await listUserImages(req.params.username, baseUrl);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/images",
  upload.single("image"),
  asyncHandler(async (req, res) => {
    const baseUrl = getRequestBaseUrl(req);
    const result = await saveUserImage({
      rawUsername: req.params.username,
      file: req.file,
      indexInput: req.body?.index ?? req.query?.index,
      captionInput: req.body?.caption,
      baseUrl,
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
    const baseUrl = getRequestBaseUrl(req);
    const result = await listUserAudio(req.params.username, baseUrl);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/audio",
  upload.single("audio"),
  asyncHandler(async (req, res) => {
    const baseUrl = getRequestBaseUrl(req);
    const result = await saveUserAudio({
      rawUsername: req.params.username,
      file: req.file,
      indexInput: req.body?.index ?? req.query?.index ?? 0,
      titleInput: req.body?.title,
      baseUrl,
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

// Book settings (pageCount, showText)
app.put(
  "/api/books/:username/book-settings",
  asyncHandler(async (req, res) => {
    const result = await saveBookSettings({
      rawUsername: req.params.username,
      pageCount: req.body?.pageCount,
      showText: req.body?.showText,
    });
    res.json(result);
  })
);

// Arrow Heart Hit media (custom heart-shaped image + hit audio)
app.get(
  "/api/books/:username/arrow",
  asyncHandler(async (req, res) => {
    const baseUrl = getRequestBaseUrl(req);
    const result = await getArrowMedia(req.params.username, baseUrl);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/arrow/image",
  upload.single("image"),
  asyncHandler(async (req, res) => {
    const baseUrl = getRequestBaseUrl(req);
    const result = await saveArrowImage({
      rawUsername: req.params.username,
      file: req.file,
      baseUrl,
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
    const baseUrl = getRequestBaseUrl(req);
    const result = await saveArrowAudio({
      rawUsername: req.params.username,
      file: req.file,
      titleInput: req.body?.title,
      baseUrl,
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
    const baseUrl = getRequestBaseUrl(req);
    const result = await getHeartsMedia(req.params.username, baseUrl);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/hearts/images",
  upload.single("image"),
  asyncHandler(async (req, res) => {
    const baseUrl = getRequestBaseUrl(req);
    const result = await saveHeartsImage({
      rawUsername: req.params.username,
      file: req.file,
      indexInput: req.body?.index ?? req.query?.index,
      captionInput: req.body?.caption,
      baseUrl,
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
    const baseUrl = getRequestBaseUrl(req);
    const result = await saveHeartsAudio({
      rawUsername: req.params.username,
      file: req.file,
      titleInput: req.body?.title,
      baseUrl,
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
    const baseUrl = getRequestBaseUrl(req);
    const result = await getGalleryMedia(req.params.username, baseUrl);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/gallery/images",
  upload.single("image"),
  asyncHandler(async (req, res) => {
    const baseUrl = getRequestBaseUrl(req);
    const result = await saveGalleryImage({
      rawUsername: req.params.username,
      file: req.file,
      indexInput: req.body?.index ?? req.query?.index,
      captionInput: req.body?.caption,
      baseUrl,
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
    const baseUrl = getRequestBaseUrl(req);
    const result = await saveGalleryAudio({
      rawUsername: req.params.username,
      file: req.file,
      titleInput: req.body?.title,
      baseUrl,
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
    const baseUrl = getRequestBaseUrl(req);
    const result = await getSpecialNoteMedia(req.params.username, baseUrl);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/special-note/audio",
  upload.single("audio"),
  asyncHandler(async (req, res) => {
    const baseUrl = getRequestBaseUrl(req);
    const result = await saveSpecialNoteAudio({
      rawUsername: req.params.username,
      file: req.file,
      titleInput: req.body?.title,
      baseUrl,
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
    const baseUrl = getRequestBaseUrl(req);
    const result = await getBookVideo(req.params.username, baseUrl);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/video",
  upload.single("video"),
  asyncHandler(async (req, res) => {
    const baseUrl = getRequestBaseUrl(req);
    const result = await saveBookVideo({
      rawUsername: req.params.username,
      file: req.file,
      titleInput: req.body?.title,
      baseUrl,
    });
    res.status(201).json(result);
  })
);

app.post(
  "/api/books/:username/video/client-token",
  asyncHandler(async (req, res) => {
    const result = await createBookVideoClientToken({
      rawUsername: req.params.username,
      filename: req.body?.filename,
    });
    res.json(result);
  })
);

app.post(
  "/api/books/:username/video/complete",
  asyncHandler(async (req, res) => {
    const result = await completeBookVideoUpload({
      rawUsername: req.params.username,
      url: req.body?.url,
      pathname: req.body?.pathname,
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
    const baseUrl = getRequestBaseUrl(req);
    const result = await listWishPhotos(req.params.username, baseUrl);
    res.json(result);
  })
);

app.post(
  "/api/books/:username/wish-photos",
  upload.single("image"),
  asyncHandler(async (req, res) => {
    const baseUrl = getRequestBaseUrl(req);
    const result = await saveWishPhoto({
      rawUsername: req.params.username,
      file: req.file,
      captionInput: req.body?.caption,
      baseUrl,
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
    const baseUrl = getRequestBaseUrl(req);
    const result = await getWishPhotosByShareId(req.params.shareId, baseUrl);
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
        ? `File too large. Maximum allowed size is ${MAX_FILE_SIZE_BYTES / (1024 * 1024)} MB.`
        : err.message;
    return res.status(status).json({ error: message });
  }

  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }

  console.error("[backend error]", err);
  return res.status(500).json({
    error: err?.message || "Internal server error",
  });
});

export default app;
