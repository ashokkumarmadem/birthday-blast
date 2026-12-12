import { v2 as cloudinary } from "cloudinary";

const VALID_RESOURCE_TYPES = new Set(["image", "video", "raw"]);

let configuredSignature = "";

function cleanEnvValue(raw) {
  return String(raw || "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .trim();
}

/**
 * Normalize the base Cloudinary folder from CLOUDINARY_FOLDER (defaults to "birthday-blast").
 */
export function getBaseCloudinaryFolder() {
  const raw = cleanEnvValue(process.env.CLOUDINARY_FOLDER || "birthday-blast");
  const cleaned = raw.replace(/^\/+|\/+$/g, "");
  return cleaned || "birthday-blast";
}

/**
 * Return raw Cloudinary credentials from environment variables.
 */
export function getCloudinaryConfig() {
  return {
    cloudName: cleanEnvValue(process.env.CLOUDINARY_CLOUD_NAME),
    apiKey: cleanEnvValue(process.env.CLOUDINARY_API_KEY),
    apiSecret: cleanEnvValue(process.env.CLOUDINARY_API_SECRET),
    folder: getBaseCloudinaryFolder(),
  };
}

/**
 * Check whether all required Cloudinary environment variables are present.
 */
export function isCloudinaryConfigured() {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  return Boolean(cloudName && apiKey && apiSecret);
}

/**
 * Configure and return the Cloudinary v2 client. Throws if credentials are missing.
 */
export function getCloudinaryClient() {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  if (!cloudName || !apiKey || !apiSecret) {
    const err = new Error(
      "Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET."
    );
    err.status = 503;
    throw err;
  }

  const nextSig = `${cloudName}:${apiKey}:${apiSecret}`;
  if (configuredSignature !== nextSig) {
    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });
    configuredSignature = nextSig;
  }

  return cloudinary;
}

/**
 * Build the Cloudinary folder path for a specific bookKey.
 */
export function getBookCloudinaryFolder(bookKey) {
  return `${getBaseCloudinaryFolder()}/books/${bookKey}`;
}

/**
 * Upload an in-memory Buffer to Cloudinary with resource_type: "auto" (supports images, audio, video).
 */
export async function uploadBufferToCloudinary(
  buffer,
  { folder, publicId, resourceType = "auto", overwrite = true } = {}
) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const err = new Error("Empty file buffer provided for upload.");
    err.status = 400;
    throw err;
  }

  const client = getCloudinaryClient();
  const targetFolder = folder || getBaseCloudinaryFolder();

  const uploadOptions = {
    folder: targetFolder,
    resource_type: resourceType,
    overwrite,
    invalidate: true,
    use_filename: false,
    unique_filename: !publicId,
  };

  if (publicId) {
    uploadOptions.public_id = publicId;
  }

  const result = await new Promise((resolve, reject) => {
    const stream = client.uploader.upload_stream(uploadOptions, (error, res) => {
      if (error) return reject(error);
      return resolve(res);
    });
    stream.on("error", reject);
    stream.end(buffer);
  });

  return {
    secure_url: result.secure_url,
    public_id: result.public_id,
    resource_type: VALID_RESOURCE_TYPES.has(result.resource_type)
      ? result.resource_type
      : "raw",
    format: result.format || "",
    bytes: Number(result.bytes || buffer.length || 0),
    original_filename: result.original_filename || "",
  };
}

/**
 * Generate a signed Cloudinary upload payload so the browser can upload heavy audio/video
 * directly to Cloudinary, bypassing Vercel's 4.5 MB serverless body size limit.
 */
export function createSignedCloudinaryUpload({ bookKey, publicId } = {}) {
  const client = getCloudinaryClient();
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const folder = bookKey ? getBookCloudinaryFolder(bookKey) : getBaseCloudinaryFolder();
  const timestamp = Math.round(Date.now() / 1000);

  const paramsToSign = {
    folder,
    timestamp,
  };
  if (publicId) {
    paramsToSign.public_id = publicId;
  }

  const signature = client.utils.api_sign_request(paramsToSign, apiSecret);

  return {
    signature,
    timestamp,
    cloudName,
    apiKey,
    folder,
    ...(publicId ? { publicId } : {}),
    resourceType: "auto",
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/auto/upload`,
  };
}

/**
 * Validate metadata returned by a client-side direct Cloudinary upload before persisting to MongoDB.
 * Supports both Fixed Folder mode (public_id includes folder/) and Dynamic Folder mode (asset_folder matches folder).
 */
export function validateDirectCloudinaryAsset(bookKey, payload = {}) {
  const { cloudName } = getCloudinaryConfig();
  const expectedFolder = getBookCloudinaryFolder(bookKey);
  const expectedPrefix = `${expectedFolder}/`;

  const secureUrl = String(payload.secure_url || payload.url || "").trim();
  const publicId = String(payload.public_id || "").trim();
  const assetFolder = String(payload.asset_folder || "").trim().replace(/^\/+|\/+$/g, "");
  const resourceType = String(payload.resource_type || "").trim().toLowerCase();

  if (!secureUrl || !publicId) {
    const err = new Error("Missing Cloudinary secure_url or public_id.");
    err.status = 400;
    throw err;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(secureUrl);
  } catch {
    const err = new Error("Invalid Cloudinary secure_url.");
    err.status = 400;
    throw err;
  }

  if (
    parsedUrl.protocol !== "https:" ||
    parsedUrl.hostname !== "res.cloudinary.com" ||
    (cloudName && !parsedUrl.pathname.toLowerCase().startsWith(`/${cloudName.toLowerCase()}/`))
  ) {
    const err = new Error("Provided URL is not a valid Cloudinary asset URL for this cloud.");
    err.status = 400;
    throw err;
  }

  const hasUnsafePath =
    publicId.includes("..") ||
    publicId.startsWith("/") ||
    !/^[a-zA-Z0-9_./-]+$/.test(publicId);
  const matchesFolder =
    publicId.startsWith(expectedPrefix) ||
    assetFolder === expectedFolder ||
    (!publicId.includes("/") && parsedUrl.pathname.includes(`/${publicId}`));

  if (hasUnsafePath || !matchesFolder) {
    const err = new Error("Invalid Cloudinary public_id for this book.");
    err.status = 400;
    throw err;
  }

  const normalizedType = VALID_RESOURCE_TYPES.has(resourceType) ? resourceType : "video";

  return {
    secure_url: secureUrl,
    public_id: publicId,
    resource_type: normalizedType,
    format: String(payload.format || "").trim().slice(0, 20),
    bytes: Number.isFinite(Number(payload.bytes)) ? Number(payload.bytes) : 0,
  };
}

/**
 * Verify Cloudinary credentials by calling the Admin ping endpoint.
 */
export async function verifyCloudinaryCredentials() {
  const client = getCloudinaryClient();
  const { cloudName } = getCloudinaryConfig();
  const res = await client.api.ping();
  return { ok: res?.status === "ok", cloudName };
}

/**
 * Delete a single Cloudinary asset by public_id and resource_type.
 */
export async function deleteCloudinaryAsset(publicId, resourceType = "image") {
  if (!publicId) return null;
  const client = getCloudinaryClient();
  const resolvedType = VALID_RESOURCE_TYPES.has(resourceType) ? resourceType : "image";

  const res = await client.uploader.destroy(publicId, {
    resource_type: resolvedType,
    invalidate: true,
  });

  return res;
}

/**
 * Delete multiple Cloudinary assets ({ public_id, resource_type }).
 */
export async function deleteCloudinaryAssets(assets = []) {
  const unique = new Map();
  for (const item of assets) {
    if (item?.public_id) {
      unique.set(`${item.resource_type || "image"}:${item.public_id}`, {
        public_id: item.public_id,
        resource_type: item.resource_type || "image",
      });
    }
  }

  if (unique.size === 0) return [];
  return Promise.all(
    Array.from(unique.values()).map((asset) =>
      deleteCloudinaryAsset(asset.public_id, asset.resource_type).catch((err) => {
        console.warn("[cloudinary destroy warning]", asset.public_id, err?.message || err);
        return null;
      })
    )
  );
}

/**
 * Best-effort cleanup of an entire book's Cloudinary folder across all resource types.
 */
export async function deleteBookCloudinaryFolder(bookKey) {
  const client = getCloudinaryClient();
  const prefix = `${getBookCloudinaryFolder(bookKey)}/`;

  await Promise.all(
    ["image", "video", "raw"].map((resourceType) =>
      client.api
        .delete_resources_by_prefix(prefix, { resource_type: resourceType, invalidate: true })
        .catch(() => null)
    )
  );

  await client.api.delete_folder(getBookCloudinaryFolder(bookKey)).catch(() => null);
}
