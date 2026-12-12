import { prepareImageForUpload } from "./imageUpload";

const RAW_API_URL = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");
const SERVER_MULTIPART_SAFE_BYTES = 3.8 * 1024 * 1024;

export function getApiBaseUrl() {
  return RAW_API_URL;
}

export function normalizeUsername(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function isValidUsername(username) {
  const clean = normalizeUsername(username);
  return Boolean(clean) && clean !== "_index";
}

async function parseJsonResponse(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

/**
 * Request a signed Cloudinary upload token from the backend and upload directly
 * from the browser to Cloudinary, bypassing Vercel's 4.5 MB serverless body limit.
 */
async function uploadMediaDirectToCloudinary(username, file, category, onProgress) {
  const clean = normalizeUsername(username);
  const sigRes = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/upload-signature`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category,
        filename: file?.name || "media",
      }),
    }
  );
  const sig = await parseJsonResponse(sigRes);

  const formData = new FormData();
  formData.append("file", file);
  formData.append("api_key", sig.apiKey);
  formData.append("timestamp", String(sig.timestamp));
  formData.append("signature", sig.signature);
  formData.append("folder", sig.folder);
  if (sig.publicId) {
    formData.append("public_id", sig.publicId);
  }

  const uploaded = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", sig.uploadUrl);

    if (onProgress && xhr.upload) {
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };
    }

    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
        resolve(data);
      } else {
        reject(
          new Error(
            data?.error?.message || `Cloudinary upload failed (${xhr.status})`
          )
        );
      }
    };

    xhr.onerror = () => {
      reject(new Error("Network error while uploading media to Cloudinary."));
    };

    xhr.send(formData);
  });

  return {
    secure_url: uploaded.secure_url,
    public_id: uploaded.public_id,
    asset_folder: uploaded.asset_folder || sig.folder || "",
    resource_type: uploaded.resource_type,
    format: uploaded.format || "",
    bytes: uploaded.bytes || file?.size || 0,
    filename: file?.name || uploaded.original_filename || "media",
    contentType: file?.type || "",
  };
}

async function uploadDirectAudioAndSave(username, file, category, endpointPath, extraPayload = {}, onProgress) {
  const clean = normalizeUsername(username);
  const asset = await uploadMediaDirectToCloudinary(clean, file, category, onProgress);

  const payload = {
    ...asset,
    ...extraPayload,
  };
  if (typeof extraPayload.title === "string" && extraPayload.title.trim()) {
    payload.title = extraPayload.title.trim();
  } else {
    delete payload.title;
  }

  const res = await fetch(`${RAW_API_URL}${endpointPath}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res);
}

async function uploadImageWithFallback(username, file, category, endpointPath, fields = {}) {
  const clean = normalizeUsername(username);
  const optimized = await prepareImageForUpload(file);

  if (optimized && optimized.size > SERVER_MULTIPART_SAFE_BYTES) {
    const asset = await uploadMediaDirectToCloudinary(clean, optimized, category);
    const res = await fetch(`${RAW_API_URL}${endpointPath}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...asset,
        ...fields,
      }),
    });
    return parseJsonResponse(res);
  }

  const formData = new FormData();
  formData.append("image", optimized);
  if (fields.index !== undefined && fields.index !== null) {
    formData.append("index", String(fields.index));
  }
  if (typeof fields.caption === "string") {
    formData.append("caption", fields.caption);
  }

  const res = await fetch(`${RAW_API_URL}${endpointPath}`, {
    method: "POST",
    body: formData,
  });
  return parseJsonResponse(res);
}

export async function listUsers() {
  const res = await fetch(`${RAW_API_URL}/api/users`, { cache: "no-store" });
  return parseJsonResponse(res);
}

export async function checkUserExists(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/users/${encodeURIComponent(clean)}`,
    { cache: "no-store" }
  );
  return parseJsonResponse(res);
}

export async function createUserAccount({ adminUsername, normalUsername, name }) {
  const res = await fetch(`${RAW_API_URL}/api/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      adminUsername: String(adminUsername || "").trim(),
      normalUsername: String(normalUsername || "").trim(),
      name: String(name || "").trim(),
    }),
  });
  return parseJsonResponse(res);
}

export async function updateUserAccount(targetUsername, { adminUsername, normalUsername, name }) {
  const res = await fetch(
    `${RAW_API_URL}/api/users/${encodeURIComponent(targetUsername)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        adminUsername: normalizeUsername(adminUsername),
        normalUsername: normalizeUsername(normalUsername),
        name: String(name || "").trim(),
      }),
    }
  );
  return parseJsonResponse(res);
}

export async function deleteUserAccount(targetUsername) {
  const res = await fetch(
    `${RAW_API_URL}/api/users/${encodeURIComponent(targetUsername)}`,
    {
      method: "DELETE",
    }
  );
  return parseJsonResponse(res);
}

export async function fetchUserBookImages(username) {
  const clean = normalizeUsername(username);
  if (!isValidUsername(clean)) {
    throw new Error("Username must be 2-40 characters (letters, numbers, - or _).");
  }
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/images`
  );
  return parseJsonResponse(res);
}

export async function uploadUserBookImage(username, file, index, caption) {
  const clean = normalizeUsername(username);
  if (!isValidUsername(clean)) {
    throw new Error("Username must be 2-40 characters (letters, numbers, - or _).");
  }

  return uploadImageWithFallback(
    clean,
    file,
    "book_image",
    `/api/books/${encodeURIComponent(clean)}/images`,
    { index, caption }
  );
}

export async function updateUserBookCaption(username, index, caption) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/images/${index}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caption }),
    }
  );
  return parseJsonResponse(res);
}

export async function deleteUserBookImage(username, index) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/images/${index}`,
    {
      method: "DELETE",
    }
  );
  return parseJsonResponse(res);
}

export async function fetchUserBookAudio(username) {
  const clean = normalizeUsername(username);
  if (!isValidUsername(clean)) {
    throw new Error("Username must be 2-40 characters (letters, numbers, - or _).");
  }
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/audio`
  );
  return parseJsonResponse(res);
}

export async function uploadUserBookAudio(username, file, index = 0, title) {
  const clean = normalizeUsername(username);
  if (!isValidUsername(clean)) {
    throw new Error("Username must be 2-40 characters (letters, numbers, - or _).");
  }

  return uploadDirectAudioAndSave(
    clean,
    file,
    "book_audio",
    `/api/books/${encodeURIComponent(clean)}/audio`,
    { index, title }
  );
}

export async function deleteUserBookAudio(username, index = 0) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/audio/${index}`,
    {
      method: "DELETE",
    }
  );
  return parseJsonResponse(res);
}

export async function fetchUserPersonalize(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/personalize`
  );
  return parseJsonResponse(res);
}

export async function saveUserPersonalize(username, data) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/personalize`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }
  );
  return parseJsonResponse(res);
}

export async function saveBookSettings(username, pageCount, showText, isLove) {
  const clean = normalizeUsername(username);
  const body = {};
  if (pageCount !== undefined && pageCount !== null) {
    body.pageCount = pageCount;
  }
  if (typeof showText === "boolean") {
    body.showText = showText;
  }
  if (typeof isLove === "boolean") {
    body.isLove = isLove;
  }
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/book-settings`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );
  return parseJsonResponse(res);
}

export async function fetchArrowMedia(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/arrow`
  );
  return parseJsonResponse(res);
}

export async function uploadArrowImage(username, file) {
  const clean = normalizeUsername(username);
  return uploadImageWithFallback(
    clean,
    file,
    "arrow_image",
    `/api/books/${encodeURIComponent(clean)}/arrow/image`
  );
}

export async function deleteArrowImage(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/arrow/image`,
    {
      method: "DELETE",
    }
  );
  return parseJsonResponse(res);
}

export async function uploadArrowAudio(username, file, title) {
  const clean = normalizeUsername(username);
  return uploadDirectAudioAndSave(
    clean,
    file,
    "arrow_audio",
    `/api/books/${encodeURIComponent(clean)}/arrow/audio`,
    { title }
  );
}

export async function deleteArrowAudio(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/arrow/audio`,
    {
      method: "DELETE",
    }
  );
  return parseJsonResponse(res);
}

export async function fetchHeartsMedia(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/hearts`
  );
  return parseJsonResponse(res);
}

export async function uploadHeartsImage(username, file, index, caption) {
  const clean = normalizeUsername(username);
  return uploadImageWithFallback(
    clean,
    file,
    "hearts_image",
    `/api/books/${encodeURIComponent(clean)}/hearts/images`,
    { index, caption }
  );
}

export async function deleteHeartsImage(username, index) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/hearts/images/${index}`,
    {
      method: "DELETE",
    }
  );
  return parseJsonResponse(res);
}

export async function uploadHeartsAudio(username, file, title) {
  const clean = normalizeUsername(username);
  return uploadDirectAudioAndSave(
    clean,
    file,
    "hearts_audio",
    `/api/books/${encodeURIComponent(clean)}/hearts/audio`,
    { title }
  );
}

export async function deleteHeartsAudio(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/hearts/audio`,
    {
      method: "DELETE",
    }
  );
  return parseJsonResponse(res);
}

export async function fetchGalleryMedia(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/gallery`
  );
  return parseJsonResponse(res);
}

export async function uploadGalleryImage(username, file, index, caption) {
  const clean = normalizeUsername(username);
  return uploadImageWithFallback(
    clean,
    file,
    "gallery_image",
    `/api/books/${encodeURIComponent(clean)}/gallery/images`,
    { index, caption }
  );
}

export async function deleteGalleryImage(username, index) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/gallery/images/${index}`,
    {
      method: "DELETE",
    }
  );
  return parseJsonResponse(res);
}

export async function uploadGalleryAudio(username, file, title) {
  const clean = normalizeUsername(username);
  return uploadDirectAudioAndSave(
    clean,
    file,
    "gallery_audio",
    `/api/books/${encodeURIComponent(clean)}/gallery/audio`,
    { title }
  );
}

export async function deleteGalleryAudio(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/gallery/audio`,
    {
      method: "DELETE",
    }
  );
  return parseJsonResponse(res);
}

export async function fetchSpecialNoteMedia(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/special-note`
  );
  return parseJsonResponse(res);
}

export async function uploadSpecialNoteAudio(username, file, title) {
  const clean = normalizeUsername(username);
  return uploadDirectAudioAndSave(
    clean,
    file,
    "special_note_audio",
    `/api/books/${encodeURIComponent(clean)}/special-note/audio`,
    { title }
  );
}

export async function deleteSpecialNoteAudio(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/special-note/audio`,
    {
      method: "DELETE",
    }
  );
  return parseJsonResponse(res);
}

export async function fetchBookVideo(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/video`
  );
  return parseJsonResponse(res);
}

export async function uploadBookVideo(username, file, title, onProgress) {
  const clean = normalizeUsername(username);
  const videoTitle = (typeof title === "string" && title.trim()) || file.name || "Surprise Video";

  const asset = await uploadMediaDirectToCloudinary(
    clean,
    file,
    "book_video",
    onProgress
  );

  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/video`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...asset,
        title: videoTitle,
      }),
    }
  );
  return parseJsonResponse(res);
}

export async function deleteBookVideo(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/video`,
    {
      method: "DELETE",
    }
  );
  return parseJsonResponse(res);
}

export async function fetchWishPhotos(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/wish-photos`,
    { cache: "no-store" }
  );
  return parseJsonResponse(res);
}

export async function uploadWishPhoto(username, blobOrFile, caption = "") {
  const clean = normalizeUsername(username);
  const file =
    blobOrFile instanceof File
      ? blobOrFile
      : new File([blobOrFile], `wish-${Date.now()}.jpg`, {
          type: blobOrFile?.type || "image/jpeg",
        });
  const formData = new FormData();
  formData.append("image", file);
  if (typeof caption === "string" && caption.trim()) {
    formData.append("caption", caption.trim());
  }
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/wish-photos`,
    {
      method: "POST",
      body: formData,
    }
  );
  return parseJsonResponse(res);
}

export async function deleteWishPhoto(username, filename) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/wish-photos/${encodeURIComponent(filename)}`,
    {
      method: "DELETE",
    }
  );
  return parseJsonResponse(res);
}

export async function fetchWishPhotosByShareId(shareId) {
  const clean = normalizeUsername(shareId);
  const res = await fetch(
    `${RAW_API_URL}/api/wish-photos/share/${encodeURIComponent(clean)}`,
    { cache: "no-store" }
  );
  return parseJsonResponse(res);
}
