import { useState, useRef, useEffect } from "react";
import { DEFAULT_BIRTHDAY } from "../../config/birthdayData";
import {
  fetchSpecialNoteMedia,
  uploadSpecialNoteAudio,
  deleteSpecialNoteAudio,
  normalizeUsername,
  isValidUsername,
} from "../../utils/bookApi";
import { pop, tapChime, getDummyBookAudioUrl } from "../../utils/audio";
import { heartBurst, centre } from "../../utils/fx";

export default function SpecialNoteScene({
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

  const noteTitle =
    birthdayData.specialNote?.title || DEFAULT_BIRTHDAY.specialNote.title;
  const noteMessage =
    birthdayData.specialNote?.message || DEFAULT_BIRTHDAY.specialNote.message;

  const [audioUrl, setAudioUrl] = useState(null);
  const [audioTitle, setAudioTitle] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  const audInputRef = useRef(null);
  const audioElRef = useRef(null);

  useEffect(() => {
    if (!isValidUsername(activeUsername)) return;
    let cancelled = false;
    setIsLoading(true);
    setStatusMessage("Loading special note audio...");

    fetchSpecialNoteMedia(activeUsername)
      .then((res) => {
        if (cancelled) return;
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

  const effectiveAudioUrl = audioUrl || getDummyBookAudioUrl();

  useEffect(() => {
    const el = audioElRef.current;
    if (!el || !effectiveAudioUrl) return;
    if (!hidden && soundOn) {
      el.play()
        .then(() => {
          setIsPlaying(true);
          onComplete?.();
        })
        .catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, [hidden, soundOn, effectiveAudioUrl, onComplete]);

  const handleTogglePlayback = (e) => {
    const el = audioElRef.current;
    if (!el) return;
    tapChime();
    if (el.paused) {
      el.play()
        .then(() => {
          setIsPlaying(true);
          const [x, y] = centre(e.currentTarget);
          heartBurst(x, y);
          onComplete?.();
        })
        .catch(() => {});
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleAudioUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !isAdmin) return;

    setIsLoading(true);
    setStatusMessage("Uploading special note audio...");
    try {
      const res = await uploadSpecialNoteAudio(activeUsername, file, file.name);
      setAudioUrl(res.audioUrl);
      setAudioTitle(res.audioTitle || file.name);
      setStatusMessage("Special note audio saved!");
      pop();
    } catch (err) {
      setStatusMessage(err.message || "Failed to upload audio");
    } finally {
      setIsLoading(false);
    }
  };

  const handleRemoveAudio = async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    setStatusMessage("Removing audio...");
    try {
      await deleteSpecialNoteAudio(activeUsername);
      setAudioUrl(null);
      setAudioTitle(null);
      setStatusMessage("Reverted to default audio");
    } catch (err) {
      setStatusMessage(err.message || "Could not remove audio");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section
      ref={ref}
      className="scene"
      id="specialNote"
      data-tone="pink"
      hidden={hidden}
    >
      {isAdmin && (
        <input
          ref={audInputRef}
          type="file"
          accept="audio/*"
          style={{ display: "none" }}
          onChange={handleAudioUpload}
        />
      )}

      {effectiveAudioUrl && (
        <audio
          ref={audioElRef}
          src={effectiveAudioUrl}
          loop
          preload="auto"
          style={{ display: "none" }}
        />
      )}

      <div className="copy">
        <p className="eyebrow rise" style={{ "--i": 0 }}>
          One final keepsake
        </p>
        <h1 className="rise" style={{ "--i": 1 }} tabIndex={-1}>
          {noteTitle}
        </h1>
        <p className="lede rise" style={{ "--i": 2 }}>
          From {birthdayData.from}, just for {birthdayData.name}.
        </p>
      </div>

      <div className="stage special-note-stage" data-gesture="true">
        {isAdmin ? (
          <div className="gallery-admin-bar">
            <button
              type="button"
              className="book-user-btn primary"
              disabled={isLoading}
              onClick={() => audInputRef.current?.click()}
            >
              🎵 {audioUrl ? `Audio: ${(audioTitle || "Custom").slice(0, 16)}` : "Upload Note Audio"}
            </button>
            {audioUrl && (
              <button
                type="button"
                className="book-user-btn"
                disabled={isLoading}
                onClick={handleRemoveAudio}
              >
                ✕ Audio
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
              <span>Loading special note...</span>
            </div>
          )
        )}

        <div className="special-note-card">
          <div className="special-note-ornament">✦ ❤ ✦</div>
          <p className="special-note-body">{noteMessage}</p>
          <p className="special-note-sign">— {birthdayData.from}</p>

          <button
            type="button"
            className="special-note-audio-btn"
            onClick={handleTogglePlayback}
          >
            {isPlaying ? "⏸ Pause Audio" : "▶ Play Special Audio"}
            {audioTitle ? ` · ${audioTitle}` : ""}
          </button>
        </div>
      </div>
    </section>
  );
}
