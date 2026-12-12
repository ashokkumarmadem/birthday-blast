import mongoose from "mongoose";

const CACHE_KEY = "__birthdayBookMongooseCache";

function getCache() {
  if (!globalThis[CACHE_KEY]) {
    globalThis[CACHE_KEY] = { conn: null, promise: null };
  }
  return globalThis[CACHE_KEY];
}

/**
 * Check whether MONGODB_URI is configured.
 */
export function isMongoConfigured() {
  return Boolean((process.env.MONGODB_URI || "").trim());
}

/**
 * Serverless-safe cached MongoDB Atlas connection via Mongoose.
 * Reuses existing connections across warm Vercel Serverless Function invocations.
 */
export async function connectToDatabase() {
  const uri = (process.env.MONGODB_URI || "").trim();
  if (!uri) {
    const err = new Error(
      "MongoDB is not configured. Set MONGODB_URI in your environment variables."
    );
    err.status = 503;
    throw err;
  }

  const cache = getCache();

  if (cache.conn && mongoose.connection.readyState === 1) {
    return cache.conn;
  }

  if (!cache.promise) {
    mongoose.set("strictQuery", true);
    cache.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
      })
      .then((mongooseInstance) => mongooseInstance);
  }

  try {
    cache.conn = await cache.promise;
  } catch (err) {
    cache.promise = null;
    cache.conn = null;
    throw err;
  }

  return cache.conn;
}
