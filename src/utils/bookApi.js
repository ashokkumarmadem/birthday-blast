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
  const res = await fetch(`${RAW_API_URL}/api/users`);
  return parseJsonResponse(res);
}

export async function checkUserExists(username) {
  const clean = normalizeUsername(username);
  const res = await fetch(
    `${RAW_API_URL}/api/users/${encodeURIComponent(clean)}`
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

  const formData = new FormData();
  formData.append("image", file);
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
