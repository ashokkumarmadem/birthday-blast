import { put as putClientBlob } from "@vercel/blob/client";
import { prepareImageForUpload } from "./imageUpload";

const RAW_API_URL = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");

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

  const optimized = await prepareImageForUpload(file);
  const formData = new FormData();
  formData.append("image", optimized);
  if (index !== undefined && index !== null) {
    formData.append("index", String(index));
  }
  if (typeof caption === "string") {
    formData.append("caption", caption);
  }

  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/images`,
    {
      method: "POST",
      body: formData,
    }
  );
  return parseJsonResponse(res);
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

  const formData = new FormData();
  formData.append("audio", file);
  formData.append("index", String(index));
  if (typeof title === "string" && title.trim()) {
    formData.append("title", title.trim());
  }

  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/audio`,
    {
      method: "POST",
      body: formData,
    }
  );
  return parseJsonResponse(res);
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

export async function saveBookSettings(username, pageCount, showText) {
  const clean = normalizeUsername(username);
  const body = { pageCount };
  if (typeof showText === "boolean") {
    body.showText = showText;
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
  const optimized = await prepareImageForUpload(file);
  const formData = new FormData();
  formData.append("image", optimized);
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/arrow/image`,
    {
      method: "POST",
      body: formData,
    }
  );
  return parseJsonResponse(res);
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
  const formData = new FormData();
  formData.append("audio", file);
  if (typeof title === "string" && title.trim()) {
    formData.append("title", title.trim());
  }
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/arrow/audio`,
    {
      method: "POST",
      body: formData,
    }
  );
  return parseJsonResponse(res);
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
  const optimized = await prepareImageForUpload(file);
  const formData = new FormData();
  formData.append("image", optimized);
  if (index !== undefined && index !== null) {
    formData.append("index", String(index));
  }
  if (typeof caption === "string") {
    formData.append("caption", caption);
  }
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/hearts/images`,
    {
      method: "POST",
      body: formData,
    }
  );
  return parseJsonResponse(res);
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
  const formData = new FormData();
  formData.append("audio", file);
  if (typeof title === "string" && title.trim()) {
    formData.append("title", title.trim());
  }
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/hearts/audio`,
    {
      method: "POST",
      body: formData,
    }
  );
  return parseJsonResponse(res);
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
  const optimized = await prepareImageForUpload(file);
  const formData = new FormData();
  formData.append("image", optimized);
  if (index !== undefined && index !== null) {
    formData.append("index", String(index));
  }
  if (typeof caption === "string") {
    formData.append("caption", caption);
  }
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/gallery/images`,
    {
      method: "POST",
      body: formData,
    }
  );
  return parseJsonResponse(res);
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
  const formData = new FormData();
  formData.append("audio", file);
  if (typeof title === "string" && title.trim()) {
    formData.append("title", title.trim());
  }
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/gallery/audio`,
    {
      method: "POST",
      body: formData,
    }
  );
  return parseJsonResponse(res);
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
  const formData = new FormData();
  formData.append("audio", file);
  if (typeof title === "string" && title.trim()) {
    formData.append("title", title.trim());
  }
  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/special-note/audio`,
    {
      method: "POST",
      body: formData,
    }
  );
  return parseJsonResponse(res);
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

  // For larger videos (> 3.5 MB), try direct Vercel Blob client upload first to bypass 4.5 MB serverless cap
  if (file.size > 3.5 * 1024 * 1024) {
    const tokenRes = await fetch(
      `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/video/client-token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name }),
      }
    );
    if (tokenRes.ok) {
      const { clientToken, pathname } = await tokenRes.json();
      const uploaded = await putClientBlob(pathname, file, {
        access: "public",
        token: clientToken,
        multipart: true,
        contentType: file.type || "video/mp4",
        onUploadProgress: onProgress
          ? (ev) => onProgress(Math.round(ev.percentage || 0))
          : undefined,
      });

      const completeRes = await fetch(
        `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/video/complete`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: uploaded.url,
            pathname: uploaded.pathname,
            title: videoTitle,
          }),
        }
      );
      return parseJsonResponse(completeRes);
    }
  }

  // Direct multipart upload (used locally or for <= 3.5 MB videos on Vercel)
  const formData = new FormData();
  formData.append("video", file);
  formData.append("title", videoTitle);

  const res = await fetch(
    `${RAW_API_URL}/api/books/${encodeURIComponent(clean)}/video`,
    {
      method: "POST",
      body: formData,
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
