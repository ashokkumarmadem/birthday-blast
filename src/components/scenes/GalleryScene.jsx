import { useState, useRef, useEffect } from "react";
import {
  fetchGalleryMedia,
  uploadGalleryImage,
  deleteGalleryImage,
  uploadGalleryAudio,
  deleteGalleryAudio,
  normalizeUsername,
  isValidUsername,
} from "../../utils/bookApi";
import { pop, tapChime, getDummyBookAudioUrl } from "../../utils/audio";
import { burst, centre } from "../../utils/fx";

const DUMMY_GALLERY = [
  {
    index: 0,
    src: "https://images.unsplash.com/photo-1513151233558-d860c5398176?w=600&auto=format&fit=crop&q=80",
    caption: "Warm lights & happy smiles",
    isDummy: true,
  },
  {
    index: 1,
    src: "https://images.unsplash.com/photo-1530103862676-de8c9debad1d?w=600&auto=format&fit=crop&q=80",
    caption: "Moments worth keeping forever",
    isDummy: true,
  },
  {
    index: 2,
    src: "https://images.unsplash.com/photo-1464349095431-e9a21285b5f3?w=600&auto=format&fit=crop&q=80",
    caption: "Every celebration together",
    isDummy: true,
  },
  {
    index: 3,
    src: "https://images.unsplash.com/photo-1527529482837-4698179dc6ce?w=600&auto=format&fit=crop&q=80",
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
  const [selectedPhoto, setSelectedPhoto] = useState(null);

  const imgInputRef = useRef(null);
  const audInputRef = useRef(null);
  const audioElRef = useRef(null);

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

  const effectiveMusicUrl = audioUrl || getDummyBookAudioUrl();

  useEffect(() => {
    const el = audioElRef.current;
    if (!el || !effectiveMusicUrl) return;
    if (!hidden && soundOn) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [hidden, soundOn, effectiveMusicUrl]);

  const displayPhotos =
    images.length > 0
      ? images.map((img) => ({
          index: img.index,
          src: img.url,
          caption: img.caption || `Memory #${img.index + 1}`,
          isDummy: false,
        }))
      : DUMMY_GALLERY;

  const handlePhotoClick = (item, e) => {
    tapChime();
    pop();
    const [x, y] = centre(e.currentTarget);
    burst(x, y, 22, 7);
    setSelectedPhoto(item);
    onComplete?.();
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !isAdmin) return;

    setIsLoading(true);
    setStatusMessage("Uploading gallery photo...");
    try {
      const res = await uploadGalleryImage(activeUsername, file);
      setImages((prev) => [...prev, res.image]);
      setStatusMessage("Gallery photo added!");
      pop();
    } catch (err) {
      setStatusMessage(err.message || "Failed to upload photo");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteImage = async (index, e) => {
    e.stopPropagation();
    if (!isAdmin) return;
    setIsLoading(true);
    setStatusMessage("Removing photo...");
    try {
      await deleteGalleryImage(activeUsername, index);
      setImages((prev) => prev.filter((img) => img.index !== index));
      setStatusMessage("Photo removed");
    } catch (err) {
      setStatusMessage(err.message || "Could not remove photo");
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
      setStatusMessage("Reverted to default music");
    } catch (err) {
      setStatusMessage(err.message || "Failed to remove music");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section
      ref={ref}
      className="scene"
      id="gallery"
      data-tone="teal"
      hidden={hidden}
    >
      {isAdmin && (
        <>
          <input
            ref={imgInputRef}
            type="file"
            accept="image/*"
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

      <div className="copy">
        <p className="eyebrow rise" style={{ "--i": 0 }}>
          Before the finale
        </p>
        <h1 className="rise" style={{ "--i": 1 }} tabIndex={-1}>
          Our Photo Gallery
        </h1>
        <p className="lede rise" style={{ "--i": 2 }}>
          A collection of favourite moments captured for {birthdayName}. Tap any photo to view it up close!
        </p>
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
              + Add Gallery Photo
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

        <div className="gallery-grid">
          {displayPhotos.map((item) => (
            <div
              key={`${item.index}-${item.src}`}
              className="gallery-card"
              role="button"
              tabIndex={0}
              onClick={(e) => handlePhotoClick(item, e)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handlePhotoClick(item, e);
                }
              }}
            >
              <img src={item.src} alt={item.caption} loading="lazy" />
              <span className="gallery-caption">{item.caption}</span>
              {isAdmin && !item.isDummy && (
                <button
                  type="button"
                  className="little-heart-del"
                  aria-label="Remove gallery photo"
                  onClick={(e) => handleDeleteImage(item.index, e)}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {selectedPhoto && (
        <div
          className="gallery-lightbox"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedPhoto(null)}
        >
          <div className="gallery-lightbox-card" onClick={(e) => e.stopPropagation()}>
            <img src={selectedPhoto.src} alt={selectedPhoto.caption} />
            <p>{selectedPhoto.caption}</p>
            <button
              type="button"
              className="book-user-btn primary"
              onClick={() => setSelectedPhoto(null)}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
