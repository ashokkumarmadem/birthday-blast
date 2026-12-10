import { useState, useEffect, useCallback } from "react";
import {
  fetchWishPhotosByShareId,
  deleteWishPhoto,
} from "../utils/bookApi";
import { tapChime, pop } from "../utils/audio";

function formatCapturedAt(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export default function WishPhotosScreen({
  shareId,
  canDelete = false,
  onOpenBook,
  onNavigateHomeOrEntry,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [busyFile, setBusyFile] = useState("");
  const [lightboxPhoto, setLightboxPhoto] = useState(null);

  const loadPhotos = useCallback(async () => {
    if (!shareId) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetchWishPhotosByShareId(shareId);
      setData(res);
    } catch (err) {
      setError(err?.message || "Could not load wish photos.");
    } finally {
      setLoading(false);
    }
  }, [shareId]);

  useEffect(() => {
    loadPhotos();
  }, [loadPhotos]);

  const handleCopyLink = () => {
    tapChime();
    const url = window.location.href;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  };

  const handleDelete = async (photo) => {
    if (!canDelete || !data?.bookKey) return;
    if (!window.confirm("Remove this candle-blowing wish photo?")) return;
    setBusyFile(photo.filename);
    try {
      await deleteWishPhoto(data.bookKey, photo.filename);
      pop();
      setData((prev) =>
        prev
          ? {
              ...prev,
              photos: prev.photos.filter((p) => p.filename !== photo.filename),
              count: Math.max(0, (prev.count || prev.photos.length) - 1),
            }
          : prev
      );
      if (lightboxPhoto?.filename === photo.filename) {
        setLightboxPhoto(null);
      }
    } catch (err) {
      setError(err?.message || "Failed to delete photo.");
    } finally {
      setBusyFile("");
    }
  };

  const photos = data?.photos || [];

  return (
    <main className="auth-screen wish-gallery-screen" data-tone="dark">
      <div className="manage-card wish-gallery-card">
        <div className="manage-header">
          <div>
            <p className="auth-eyebrow">🕯️ Candle-Blowing Memories</p>
            <h1 className="auth-title">
              {data?.name ? `${data.name}'s Wish Moments` : "Birthday Wish Photos"}
            </h1>
            <p className="auth-subtitle">
              {data?.normalUsername && (
                <>
                  <code>@{data.normalUsername}</code> ·{" "}
                </>
              )}
              {photos.length} captured candle wish{photos.length === 1 ? "" : "es"}
            </p>
          </div>
          <div className="manage-header-actions">
            <button
              type="button"
              className="manage-btn primary"
              onClick={handleCopyLink}
            >
              {copied ? "✓ Route Copied!" : "🔗 Share Route"}
            </button>
            {data?.normalUsername && (
              <button
                type="button"
                className="manage-btn secondary"
                onClick={() => {
                  tapChime();
                  onOpenBook?.(data.normalUsername);
                }}
              >
                🎂 Open Book
              </button>
            )}
            <button
              type="button"
              className="manage-btn secondary"
              onClick={() => {
                tapChime();
                onNavigateHomeOrEntry?.();
              }}
            >
              ← Home
            </button>
          </div>
        </div>

        {error && (
          <div className="auth-alert auth-alert-error" role="alert">
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="manage-empty">
            <span className="btn-loader-wrap">
              <span className="api-spinner" aria-hidden="true" />
              <span>Loading captured wish photos...</span>
            </span>
          </div>
        ) : photos.length === 0 ? (
          <div className="wish-empty-box">
            <p>
              No candle-blowing wish photos saved yet! Blow out the birthday
              candles with your camera enabled and your Polaroid snapshot will
              appear right here automatically. 🎂📸
            </p>
          </div>
        ) : (
          <div className="wish-photos-grid">
            {photos.map((photo) => (
              <figure key={photo.filename} className="wish-polaroid-card">
                <button
                  type="button"
                  className="wish-polaroid-img-btn"
                  onClick={() => {
                    tapChime();
                    setLightboxPhoto(photo);
                  }}
                >
                  <img
                    src={photo.url}
                    alt={photo.caption || "Birthday wish snapshot"}
                    loading="lazy"
                  />
                </button>
                <figcaption className="wish-polaroid-meta">
                  <span className="wish-polaroid-caption">
                    {photo.caption || "Wish made!"}
                  </span>
                  {photo.createdAt && (
                    <span className="wish-polaroid-date">
                      {formatCapturedAt(photo.createdAt)}
                    </span>
                  )}
                  <div className="wish-polaroid-actions">
                    <a
                      href={photo.url}
                      download={photo.filename || "birthday-wish.jpg"}
                      target="_blank"
                      rel="noreferrer"
                      className="wish-action-link"
                    >
                      ⬇ Save
                    </a>
                    {canDelete && (
                      <button
                        type="button"
                        className="wish-action-del"
                        disabled={busyFile === photo.filename}
                        onClick={() => handleDelete(photo)}
                      >
                        {busyFile === photo.filename ? "..." : "✕ Remove"}
                      </button>
                    )}
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </div>

      {lightboxPhoto && (
        <div
          className="customizer-overlay"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="wish-lightbox"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <img
              src={lightboxPhoto.url}
              alt={lightboxPhoto.caption || "Wish photo preview"}
            />
            <div className="wish-lightbox-bar">
              <span>{formatCapturedAt(lightboxPhoto.createdAt)}</span>
              <button
                type="button"
                className="manage-btn secondary"
                onClick={() => setLightboxPhoto(null)}
              >
                Close ✕
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
