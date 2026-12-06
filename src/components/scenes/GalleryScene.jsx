import { useState, useRef, useEffect, useCallback } from "react";
import {
  fetchGalleryMedia,
  uploadGalleryImage,
  deleteGalleryImage,
  uploadGalleryAudio,
  deleteGalleryAudio,
  normalizeUsername,
  isValidUsername,
} from "../../utils/bookApi";
import { extractImagePalette } from "../../utils/imageUpload";
import { pop, tapChime, slideWhoosh, shutter } from "../../utils/audio";
import { burst, centre } from "../../utils/fx";

const DUMMY_GALLERY = [
  {
    index: 0,
    src: "https://images.unsplash.com/photo-1513151233558-d860c5398176?w=800&auto=format&fit=crop&q=80",
    caption: "Warm lights & happy smiles",
    isDummy: true,
  },
  {
    index: 1,
    src: "https://images.unsplash.com/photo-1530103862676-de8c9debad1d?w=800&auto=format&fit=crop&q=80",
    caption: "Moments worth keeping forever",
    isDummy: true,
  },
  {
    index: 2,
    src: "https://images.unsplash.com/photo-1464349095431-e9a21285b5f3?w=800&auto=format&fit=crop&q=80",
    caption: "Every celebration together",
    isDummy: true,
  },
  {
    index: 3,
    src: "https://images.unsplash.com/photo-1527529482837-4698179dc6ce?w=800&auto=format&fit=crop&q=80",
    caption: "Always cheering for you",
    isDummy: true,
  },
];

export default function GalleryScene({
  hidden,
  ref,
  username = "superstar",
  role = "user",
  soundOn = true,
  birthdayName = "Superstar",
  refreshKey = 0,
  onComplete,
}) {
  const isAdmin = role === "admin";
  const activeUsername = normalizeUsername(username) || "superstar";

  const [images, setImages] = useState([]);
  const [audioUrl, setAudioUrl] = useState(null);
  const [audioTitle, setAudioTitle] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [showOverview, setShowOverview] = useState(false);
  const [palette, setPalette] = useState(null);

  const imgInputRef = useRef(null);
  const audInputRef = useRef(null);
  const audioElRef = useRef(null);
  const swipeRef = useRef(null);

  useEffect(() => {
    if (!isValidUsername(activeUsername)) return;
    let cancelled = false;
    setIsLoading(true);
    setStatusMessage("Loading gallery...");

    fetchGalleryMedia(activeUsername)
      .then((res) => {
        if (cancelled) return;
        setImages(Array.isArray(res.images) ? res.images : []);
        setAudioUrl(res.audioUrl || null);
        setAudioTitle(res.audioTitle || null);
        setActiveIdx(0);
        setStatusMessage("");
      })
      .catch(() => {
        if (!cancelled) setStatusMessage("");
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeUsername, refreshKey]);

  const displayPhotos =
    images.length > 0
      ? images.map((img) => ({
          index: img.index,
          src: img.url,
          caption: img.caption || `Memory #${img.index + 1}`,
          isDummy: false,
        }))
      : DUMMY_GALLERY;

  const safeIdx = Math.min(activeIdx, Math.max(0, displayPhotos.length - 1));
  const activeSlide = displayPhotos[safeIdx] || displayPhotos[0];

  // Extract dynamic background colors whenever active slide image changes
  useEffect(() => {
    let active = true;
    if (!activeSlide?.src) return;
    extractImagePalette(activeSlide.src).then((colors) => {
      if (active) setPalette(colors);
    });
    return () => {
      active = false;
    };
  }, [activeSlide?.src]);

  const effectiveMusicUrl = audioUrl;

  useEffect(() => {
    const el = audioElRef.current;
    if (!el || !effectiveMusicUrl) return;
    if (!hidden && soundOn) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [hidden, soundOn, effectiveMusicUrl]);

  const goSlide = useCallback(
    (nextIdx) => {
      const len = displayPhotos.length;
      if (!len) return;
      const wrapped = ((nextIdx % len) + len) % len;
      setActiveIdx(wrapped);
      slideWhoosh();
      onComplete?.();
    },
    [displayPhotos.length, onComplete]
  );

  // Keyboard navigation inside carousel when visible
  useEffect(() => {
    if (hidden) return;
    const onKey = (e) => {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }
      if (e.key === "ArrowRight") {
        e.stopPropagation();
        goSlide(safeIdx + 1);
      } else if (e.key === "ArrowLeft") {
        e.stopPropagation();
        goSlide(safeIdx - 1);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [hidden, safeIdx, goSlide]);

  const handleSlidePointerDown = (e) => {
    swipeRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleSlidePointerUp = (e) => {
    if (!swipeRef.current) return;
    const dx = e.clientX - swipeRef.current.x;
    const dy = e.clientY - swipeRef.current.y;
    swipeRef.current = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      goSlide(safeIdx + (dx < 0 ? 1 : -1));
    }
  };

  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0 || !isAdmin) return;

    setIsLoading(true);
    let added = [];
    try {
      for (let i = 0; i < files.length; i++) {
        setStatusMessage(
          files.length > 1
            ? `Uploading image ${i + 1} of ${files.length}...`
            : "Uploading gallery image..."
        );
        const res = await uploadGalleryImage(activeUsername, files[i]);
        added.push(res.image);
      }
      setImages((prev) => {
        const next = [...prev, ...added];
        setActiveIdx(next.length - 1);
        return next;
      });
      setStatusMessage(
        `${added.length} image${added.length === 1 ? "" : "s"} added!`
      );
      pop();
    } catch (err) {
      if (added.length > 0) {
        setImages((prev) => [...prev, ...added]);
      }
      setStatusMessage(err.message || "Failed to upload image");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteImage = async (index, e) => {
    e?.stopPropagation();
    if (!isAdmin) return;
    setIsLoading(true);
    setStatusMessage("Removing image...");
    try {
      await deleteGalleryImage(activeUsername, index);
      setImages((prev) => {
        const next = prev.filter((img) => img.index !== index);
        setActiveIdx((cur) => Math.max(0, Math.min(cur, next.length - 1)));
        return next;
      });
      setStatusMessage("Image removed");
    } catch (err) {
      setStatusMessage(err.message || "Could not remove image");
    } finally {
      setIsLoading(false);
    }
  };

  const handleAudioUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !isAdmin) return;

    setIsLoading(true);
    setStatusMessage("Uploading gallery music...");
    try {
      const res = await uploadGalleryAudio(activeUsername, file, file.name);
      setAudioUrl(res.audioUrl);
      setAudioTitle(res.audioTitle || file.name);
      setStatusMessage("Gallery music saved!");
      pop();
    } catch (err) {
      setStatusMessage(err.message || "Failed to upload music");
    } finally {
      setIsLoading(false);
    }
  };

  const handleRemoveAudio = async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    setStatusMessage("Removing gallery music...");
    try {
      await deleteGalleryAudio(activeUsername);
      setAudioUrl(null);
      setAudioTitle(null);
      setStatusMessage("Music removed");
    } catch (err) {
      setStatusMessage(err.message || "Failed to remove music");
    } finally {
      setIsLoading(false);
    }
  };

  const dynamicBgStyle = {
    background: palette
      ? `radial-gradient(circle at 60% 40%, ${palette.accent}, ${palette.glow} 45%, ${palette.base} 90%)`
      : "radial-gradient(circle at 60% 40%, rgba(0, 167, 181, 0.35), rgba(16, 20, 28, 0.92))",
  };

  return (
    <section
      ref={ref}
      className="scene gallery-scene"
      id="gallery"
      data-tone="teal"
      hidden={hidden}
    >
      {/* Dynamic adaptive background matching the active carousel image */}
      <div className="gallery-dynamic-bg" style={dynamicBgStyle} aria-hidden="true">
        {activeSlide?.src && (
          <div
            className="gallery-dynamic-blur"
            style={{ backgroundImage: `url("${activeSlide.src}")` }}
          />
        )}
        <div className="gallery-dynamic-scrim" />
      </div>

      {isAdmin && (
        <>
          <input
            ref={imgInputRef}
            type="file"
            accept="image/*"
            multiple
            style={{ display: "none" }}
            onChange={handleImageUpload}
          />
          <input
            ref={audInputRef}
            type="file"
            accept="audio/*"
            style={{ display: "none" }}
            onChange={handleAudioUpload}
          />
        </>
      )}

      {effectiveMusicUrl && (
        <audio
          ref={audioElRef}
          src={effectiveMusicUrl}
          loop
          preload="auto"
          style={{ display: "none" }}
        />
      )}

      <div className="copy gallery-copy">
        <p className="eyebrow rise" style={{ "--i": 0 }}>
          Before the finale
        </p>
        <h1 className="rise" style={{ "--i": 1 }} tabIndex={-1}>
          Photo Gallery
        </h1>
        <p className="lede rise" style={{ "--i": 2 }}>
          Swipe or tap through the highlights for {birthdayName}.
        </p>
        <div className="gallery-count-row">
          <button
            type="button"
            className="gallery-count-btn"
            onClick={() => {
              tapChime();
              setShowOverview((v) => !v);
            }}
          >
            🖼️ Total Images: {displayPhotos.length} ({safeIdx + 1} / {displayPhotos.length})
          </button>
        </div>
      </div>

      <div className="stage gallery-stage" data-gesture="true">
        {isAdmin ? (
          <div className="gallery-admin-bar">
            <button
              type="button"
              className="book-user-btn primary"
              disabled={isLoading}
              onClick={() => imgInputRef.current?.click()}
            >
              + Upload Images
            </button>
            <button
              type="button"
              className="book-user-btn"
              disabled={isLoading}
              onClick={() => audInputRef.current?.click()}
            >
              🎵 {audioUrl ? `Music: ${(audioTitle || "Custom").slice(0, 14)}` : "Gallery Music"}
            </button>
            {audioUrl && (
              <button
                type="button"
                className="book-user-btn"
                disabled={isLoading}
                onClick={handleRemoveAudio}
              >
                ✕ Music
              </button>
            )}
            {(isLoading || statusMessage) && (
              <span className="book-upload-status" role="status">
                {isLoading && <span className="api-spinner" aria-hidden="true" />}
                <span>{statusMessage || "Loading..."}</span>
              </span>
            )}
          </div>
        ) : (
          isLoading && (
            <div className="api-loader-pill" role="status">
              <span className="api-spinner" aria-hidden="true" />
              <span>Loading gallery...</span>
            </div>
          )
        )}

        {/* Carousel Showcase */}
        <div
          className="gallery-carousel"
          onPointerDown={handleSlidePointerDown}
          onPointerUp={handleSlidePointerUp}
        >
          <button
            type="button"
            className="carousel-nav-btn prev"
            aria-label="Previous image"
            onClick={() => goSlide(safeIdx - 1)}
          >
            ‹
          </button>

          <div
            className="carousel-frame"
            onClick={(e) => {
              shutter();
              pop();
              const [x, y] = centre(e.currentTarget);
              burst(x, y, 24, 7);
              onComplete?.();
            }}
          >
            {activeSlide && (
              <>
                <img
                  key={activeSlide.src}
                  src={activeSlide.src}
                  alt={activeSlide.caption}
                  className="carousel-img"
                  draggable={false}
                />
                {isAdmin && !activeSlide.isDummy && (
                  <button
                    type="button"
                    className="little-heart-del carousel-del-btn"
                    aria-label="Remove current gallery photo"
                    onClick={(e) => handleDeleteImage(activeSlide.index, e)}
                  >
                    ✕
                  </button>
                )}
              </>
            )}
          </div>

          <button
            type="button"
            className="carousel-nav-btn next"
            aria-label="Next image"
            onClick={() => goSlide(safeIdx + 1)}
          >
            ›
          </button>
        </div>

        <div className="carousel-footer">
          <div className="carousel-dots" role="tablist" aria-label="Gallery slides">
            {displayPhotos.map((item, i) => (
              <button
                key={`${item.index}-${i}`}
                type="button"
                role="tab"
                aria-selected={i === safeIdx}
                aria-label={`Image ${i + 1}`}
                className={`carousel-dot ${i === safeIdx ? "active" : ""}`}
                onClick={() => goSlide(i)}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Overview Drawer triggered by the Total Images button */}
      {showOverview && (
        <div
          className="gallery-lightbox"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowOverview(false)}
        >
          <div
            className="gallery-overview-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="gallery-overview-header">
              <strong>All Gallery Images ({displayPhotos.length})</strong>
              <button
                type="button"
                className="book-user-btn primary"
                onClick={() => setShowOverview(false)}
              >
                Close
              </button>
            </div>
            <div className="gallery-overview-grid">
              {displayPhotos.map((item, i) => (
                <div
                  key={`${item.index}-${i}`}
                  className={`gallery-thumb ${i === safeIdx ? "is-current" : ""}`}
                  onClick={() => {
                    goSlide(i);
                    setShowOverview(false);
                  }}
                >
                  <img src={item.src} alt={item.caption} />
                  <span>#{i + 1}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
