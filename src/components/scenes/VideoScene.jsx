import { useState, useRef, useEffect } from "react";
import { DEFAULT_BIRTHDAY } from "../../config/birthdayData";
import {
  fetchBookVideo,
  uploadBookVideo,
  deleteBookVideo,
  normalizeUsername,
  isValidUsername,
} from "../../utils/bookApi";
import { pop, sparkleChime } from "../../utils/audio";
import { burst } from "../../utils/fx";

export default function VideoScene({
  hidden,
  ref,
  username = "superstar",
  role = "user",
  soundOn = true,
  birthdayData = DEFAULT_BIRTHDAY,
  refreshKey = 0,
  onComplete,
}) {
  const isAdmin = role === "admin";
  const activeUsername = normalizeUsername(username) || "superstar";

  const title = birthdayData.videoTitle || DEFAULT_BIRTHDAY.videoTitle;

  const [videoUrl, setVideoUrl] = useState(null);
  const [videoName, setVideoName] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  const vidInputRef = useRef(null);
  const videoElRef = useRef(null);

  useEffect(() => {
    if (!isValidUsername(activeUsername)) return;
    let cancelled = false;
    setIsLoading(true);
    setStatusMessage("Loading video...");

    fetchBookVideo(activeUsername)
      .then((res) => {
        if (cancelled) return;
        setVideoUrl(res.videoUrl || null);
        setVideoName(res.videoTitle || null);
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

  useEffect(() => {
    const el = videoElRef.current;
    if (!el) return;
    el.muted = !soundOn;
    if (hidden) {
      el.pause();
    }
  }, [hidden, soundOn]);

  const handleVideoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !isAdmin) return;

    setIsLoading(true);
    setStatusMessage("Uploading video...");
    try {
      const res = await uploadBookVideo(
        activeUsername,
        file,
        title || file.name,
        (pct) => setStatusMessage(`Uploading video (${pct}%)...`)
      );
      setVideoUrl(res.videoUrl);
      setVideoName(res.videoTitle || file.name);
      setStatusMessage("Video saved!");
      pop();
    } catch (err) {
      setStatusMessage(err.message || "Video upload failed");
    } finally {
      setIsLoading(false);
    }
  };

  const handleRemoveVideo = async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    setStatusMessage("Removing video...");
    try {
      await deleteBookVideo(activeUsername);
      setVideoUrl(null);
      setVideoName(null);
      setStatusMessage("Video removed");
    } catch (err) {
      setStatusMessage(err.message || "Failed to remove video");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section
      ref={ref}
      className="scene"
      id="video"
      data-tone="dark"
      hidden={hidden}
    >
      {isAdmin && (
        <input
          ref={vidInputRef}
          type="file"
          accept="video/*"
          style={{ display: "none" }}
          onChange={handleVideoUpload}
        />
      )}

      <div className="copy">
        <p className="eyebrow rise" style={{ "--i": 0 }}>
          One last memory in motion
        </p>
        <h1 className="rise" style={{ "--i": 1 }} tabIndex={-1}>
          {title}
        </h1>
        <p className="lede rise" style={{ "--i": 2 }}>
          {videoUrl
            ? `Press play for a special video made for ${birthdayData.name}.`
            : isAdmin
            ? "Upload a video to share at the end of this birthday book."
            : `Made with love from ${birthdayData.from}.`}
        </p>
      </div>

      <div className="stage video-stage" data-gesture="true">
        {isAdmin ? (
          <div className="gallery-admin-bar">
            <button
              type="button"
              className="book-user-btn primary"
              disabled={isLoading}
              onClick={() => vidInputRef.current?.click()}
            >
              🎬 {videoUrl ? `Change Video (${(videoName || "Saved").slice(0, 14)})` : "Upload Video"}
            </button>
            {videoUrl && (
              <button
                type="button"
                className="book-user-btn"
                disabled={isLoading}
                onClick={handleRemoveVideo}
              >
                ✕ Video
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
              <span>Loading video...</span>
            </div>
          )
        )}

        <div className="video-player-frame">
          {videoUrl ? (
            <video
              ref={videoElRef}
              key={videoUrl}
              src={videoUrl}
              controls
              playsInline
              className="ending-video-el"
              onEnded={() => {
                sparkleChime();
                burst(window.innerWidth / 2, window.innerHeight / 2, 60, 10);
                onComplete?.();
              }}
            />
          ) : (
            <div className="video-empty-state">
              <span>🎬</span>
              <p>
                {isAdmin
                  ? "No video uploaded yet. Click Upload Video above or in Personalize."
                  : "No video has been added yet."}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
