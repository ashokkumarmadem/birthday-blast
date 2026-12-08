import { useState, useEffect } from "react";
import {
  DEFAULT_BIRTHDAY,
  calculateBirthdayStats,
  generateShareUrl,
  saveBirthdayData,
} from "../config/birthdayData";
import {
  normalizeUsername,
  saveUserPersonalize,
  uploadGalleryAudio,
  uploadSpecialNoteAudio,
  uploadBookVideo,
} from "../utils/bookApi";
import { tapChime, pop } from "../utils/audio";
import { burst } from "../utils/fx";

export default function CustomizerModal({
  birthdayData,
  bookUsername,
  onUpdateBirthdayData,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const activeFolder =
    normalizeUsername(bookUsername || birthdayData.username) ||
    DEFAULT_BIRTHDAY.username;

  const [name, setName] = useState(birthdayData.name);
  const [from, setFrom] = useState(birthdayData.from);
  const [birthDate, setBirthDate] = useState(birthdayData.birthDate || "");
  const [age, setAge] = useState(birthdayData.age ?? "");
  const [prizeTitle, setPrizeTitle] = useState(birthdayData.prize?.title || "");
  const [prizeText, setPrizeText] = useState(birthdayData.prize?.text || "");
  const [wishesText, setWishesText] = useState(
    birthdayData.wishes ? birthdayData.wishes.join(", ") : ""
  );
  const [letterText, setLetterText] = useState(
    birthdayData.letter ? birthdayData.letter.join("\n\n") : ""
  );

  // Optional Gallery (before Finale) & Special Note (after Finale)
  const [showGallery, setShowGallery] = useState(Boolean(birthdayData.showGallery));
  const [galleryAudioFile, setGalleryAudioFile] = useState(null);
  const [showSpecialNote, setShowSpecialNote] = useState(
    Boolean(birthdayData.showSpecialNote)
  );
  const [specialTitle, setSpecialTitle] = useState(
    birthdayData.specialNote?.title || DEFAULT_BIRTHDAY.specialNote.title
  );
  const [specialMessage, setSpecialMessage] = useState(
    birthdayData.specialNote?.message || DEFAULT_BIRTHDAY.specialNote.message
  );
  const [specialAudioFile, setSpecialAudioFile] = useState(null);
  const [showVideo, setShowVideo] = useState(Boolean(birthdayData.showVideo));
  const [videoTitle, setVideoTitle] = useState(
    birthdayData.videoTitle || DEFAULT_BIRTHDAY.videoTitle
  );
  const [videoFile, setVideoFile] = useState(null);
  const [uploadStatus, setUploadStatus] = useState("");

  const syncFromProps = (data) => {
    setName(data.name);
    setFrom(data.from);
    const nextDob = data.birthDate || "";
    setBirthDate(nextDob);
    const stats = calculateBirthdayStats(nextDob);
    setAge(stats ? String(stats.age) : data.age ?? "");
    setPrizeTitle(data.prize?.title || "");
    setPrizeText(data.prize?.text || "");
    setWishesText(data.wishes ? data.wishes.join(", ") : "");
    setLetterText(data.letter ? data.letter.join("\n\n") : "");
    setShowGallery(Boolean(data.showGallery));
    setShowSpecialNote(Boolean(data.showSpecialNote));
    setSpecialTitle(
      data.specialNote?.title || DEFAULT_BIRTHDAY.specialNote.title
    );
    setSpecialMessage(
      data.specialNote?.message || DEFAULT_BIRTHDAY.specialNote.message
    );
    setShowVideo(Boolean(data.showVideo));
    setVideoTitle(data.videoTitle || DEFAULT_BIRTHDAY.videoTitle);
  };

  useEffect(() => {
    syncFromProps(birthdayData);
  }, [birthdayData]);

  const handleOpen = () => {
    tapChime();
    setSaveError("");
    setUploadStatus("");
    setGalleryAudioFile(null);
    setSpecialAudioFile(null);
    setVideoFile(null);
    syncFromProps(birthdayData);
    setIsOpen(true);
  };

  const handleBirthDateChange = (e) => {
    const val = e.target.value;
    setBirthDate(val);
    const stats = calculateBirthdayStats(val);
    if (stats) {
      setAge(String(stats.age));
    }
  };

  const bdayStats = calculateBirthdayStats(birthDate);
  const parsedManualAge = parseInt(age, 10);
  const fallbackDays =
    !bdayStats && age !== "" && !isNaN(parsedManualAge) && parsedManualAge >= 0
      ? Math.round(parsedManualAge * 365.25)
      : null;

  const todayIso = (() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  })();

  const handleSave = async (e) => {
    e.preventDefault();
    setSaveError("");

    const wishesList = wishesText
      .split(",")
      .map((w) => w.trim())
      .filter(Boolean);
    const letterList = letterText
      .split("\n\n")
      .map((p) => p.trim())
      .filter(Boolean);

    const computedStats = calculateBirthdayStats(birthDate);
    const resolvedAge = computedStats
      ? computedStats.age
      : age === ""
      ? null
      : parseInt(age, 10);

    const payload = {
      name: name.trim() || DEFAULT_BIRTHDAY.name,
      from: from.trim() || DEFAULT_BIRTHDAY.from,
      birthDate: computedStats ? computedStats.birthDate : "",
      age: resolvedAge,
      wishes: wishesList.length > 0 ? wishesList : DEFAULT_BIRTHDAY.wishes,
      prize: {
        title: prizeTitle.trim() || DEFAULT_BIRTHDAY.prize.title,
        text: prizeText.trim() || DEFAULT_BIRTHDAY.prize.text,
      },
      letter: letterList.length > 0 ? letterList : DEFAULT_BIRTHDAY.letter,
      showGallery,
      showSpecialNote,
      specialNote: {
        title: specialTitle.trim() || DEFAULT_BIRTHDAY.specialNote.title,
        message: specialMessage.trim() || DEFAULT_BIRTHDAY.specialNote.message,
      },
      showVideo,
      videoTitle: videoTitle.trim() || DEFAULT_BIRTHDAY.videoTitle,
    };

    setIsSaving(true);
    setUploadStatus("Saving settings...");
    try {
      const res = await saveUserPersonalize(activeFolder, payload);

      if (showGallery && galleryAudioFile) {
        setUploadStatus("Uploading gallery music...");
        await uploadGalleryAudio(activeFolder, galleryAudioFile, galleryAudioFile.name);
      }
      if (showSpecialNote && specialAudioFile) {
        setUploadStatus("Uploading special note audio...");
        await uploadSpecialNoteAudio(
          activeFolder,
          specialAudioFile,
          specialAudioFile.name
        );
      }
      if (showVideo && videoFile) {
        setUploadStatus("Uploading video...");
        await uploadBookVideo(
          activeFolder,
          videoFile,
          payload.videoTitle,
          (pct) => setUploadStatus(`Uploading video (${pct}%)...`)
        );
      }

      const saved = res?.personalize || payload;
      const updated = {
        ...birthdayData,
        username: activeFolder,
        name: saved.name || payload.name,
        from: saved.from || payload.from,
        birthDate:
          saved.birthDate !== undefined ? saved.birthDate : payload.birthDate,
        age: saved.age !== undefined ? saved.age : payload.age,
        wishes: saved.wishes || payload.wishes,
        prize: saved.prize || payload.prize,
        letter: saved.letter || payload.letter,
        showGallery:
          saved.showGallery !== undefined ? saved.showGallery : payload.showGallery,
        showSpecialNote:
          saved.showSpecialNote !== undefined
            ? saved.showSpecialNote
            : payload.showSpecialNote,
        specialNote: saved.specialNote || payload.specialNote,
        showVideo:
          saved.showVideo !== undefined ? saved.showVideo : payload.showVideo,
        videoTitle: saved.videoTitle || payload.videoTitle,
      };
      saveBirthdayData(updated);
      onUpdateBirthdayData(updated);
      setGalleryAudioFile(null);
      setSpecialAudioFile(null);
      setVideoFile(null);
      setUploadStatus("");
      pop();
      burst(window.innerWidth / 2, window.innerHeight / 2, 50, 9);
      setIsOpen(false);
    } catch (err) {
      setSaveError(err?.message || "Failed to save personalization to server.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyLink = () => {
    tapChime();
    const currentData = {
      username: activeFolder,
      name,
      from,
      birthDate,
      age: bdayStats ? bdayStats.age : age === "" ? null : parseInt(age, 10),
      prize: { title: prizeTitle, text: prizeText },
    };
    const shareUrl = generateShareUrl(currentData);
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  };

  const handleReset = () => {
    syncFromProps(DEFAULT_BIRTHDAY);
    setGalleryAudioFile(null);
    setSpecialAudioFile(null);
    setVideoFile(null);
    tapChime();
  };

  return (
    <>
      <button
        className="customizer-toggle-btn"
        aria-label="Customize card"
        title="Personalize this birthday card"
        onClick={handleOpen}
      >
        <span className="wand-icon">✨</span>
        <span className="toggle-label">Personalize</span>
      </button>

      {isOpen && (
        <div className="customizer-overlay" onClick={() => setIsOpen(false)}>
          <div
            className="customizer-dialog"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="customizer-title"
          >
            <div className="customizer-header">
              <h2 id="customizer-title">✨ Personalize Birthday Card</h2>
              <button
                className="close-btn"
                aria-label="Close"
                onClick={() => setIsOpen(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="customizer-form">
              <div className="form-group">
                <label>Saving to Book Folder</label>
                <input
                  type="text"
                  value={`@${activeFolder}`}
                  readOnly
                  aria-readonly="true"
                />
              </div>

              <div className="form-group">
                <label htmlFor="c-name">Birthday Person's Name</label>
                <input
                  id="c-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Maya"
                  required
                  disabled={isSaving}
                />
              </div>

              <div className="form-row two-cols">
                <div className="form-group">
                  <label htmlFor="c-birthdate">Birthday Date (Date Picker)</label>
                  <input
                    id="c-birthdate"
                    type="date"
                    max={todayIso}
                    value={birthDate}
                    onChange={handleBirthDateChange}
                    disabled={isSaving}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="c-age">Age (auto-calculated or edit)</label>
                  <input
                    id="c-age"
                    type="number"
                    min="0"
                    max="150"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="e.g. 25"
                    disabled={isSaving}
                  />
                </div>
              </div>

              {(bdayStats || fallbackDays != null) && (
                <div className="customizer-date-stats" role="status">
                  {bdayStats ? (
                    <>
                      <span>🎂 <strong>{bdayStats.formattedDate}</strong></span>
                      <span>· Age: <strong>{bdayStats.age}</strong></span>
                      <span>· <strong>{bdayStats.daysLived.toLocaleString()}</strong> days so far</span>
                      <span>
                        · {bdayStats.isBirthdayToday
                          ? "🎉 Happy Birthday Today!"
                          : `⏳ ${bdayStats.daysUntilNext} day${bdayStats.daysUntilNext === 1 ? "" : "s"} to next bday`}
                      </span>
                    </>
                  ) : (
                    <span>
                      ✨ Approx. <strong>{fallbackDays.toLocaleString()}</strong> days so far (pick a Birthday Date for exact days)
                    </span>
                  )}
                </div>
              )}

              <div className="form-group">
                <label htmlFor="c-from">From (Your Name / Relationship)</label>
                <input
                  id="c-from"
                  type="text"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  placeholder="e.g. your bestie"
                  required
                  disabled={isSaving}
                />
              </div>

              <div className="form-group">
                <label htmlFor="c-wishes">
                  Balloon Wishes (comma-separated)
                </label>
                <input
                  id="c-wishes"
                  type="text"
                  value={wishesText}
                  onChange={(e) => setWishesText(e.target.value)}
                  placeholder="Joy, Big laughs, Adventure, More cake"
                  disabled={isSaving}
                />
              </div>

              <div className="form-group">
                <label htmlFor="c-prize-title">Coupon Present Title</label>
                <input
                  id="c-prize-title"
                  type="text"
                  value={prizeTitle}
                  onChange={(e) => setPrizeTitle(e.target.value)}
                  placeholder="One whole day of your favourite everything"
                  disabled={isSaving}
                />
              </div>

              <div className="form-group">
                <label htmlFor="c-prize-text">Coupon Terms / Note</label>
                <input
                  id="c-prize-text"
                  type="text"
                  value={prizeText}
                  onChange={(e) => setPrizeText(e.target.value)}
                  placeholder="Food, films and plans all chosen by you."
                  disabled={isSaving}
                />
              </div>

              <div className="form-group">
                <label htmlFor="c-letter">
                  Letter Message (double line break for paragraphs)
                </label>
                <textarea
                  id="c-letter"
                  rows={4}
                  value={letterText}
                  onChange={(e) => setLetterText(e.target.value)}
                  placeholder="Paragraph 1...&#10;&#10;Paragraph 2..."
                  disabled={isSaving}
                />
              </div>

              {/* Optional Gallery Section Checkbox */}
              <div className="customizer-check-card">
                <label className="customizer-checkbox-row" htmlFor="c-show-gallery">
                  <input
                    id="c-show-gallery"
                    type="checkbox"
                    checked={showGallery}
                    onChange={(e) => setShowGallery(e.target.checked)}
                    disabled={isSaving}
                  />
                  <span>Show Photo Gallery before Finale (with music)</span>
                </label>
                {showGallery && (
                  <div className="customizer-subfields">
                    <div className="form-group">
                      <label htmlFor="c-gallery-audio">
                        Gallery Music File (optional — also editable on Gallery page)
                      </label>
                      <input
                        id="c-gallery-audio"
                        type="file"
                        accept="audio/*"
                        disabled={isSaving}
                        onChange={(e) =>
                          setGalleryAudioFile(e.target.files?.[0] || null)
                        }
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Optional Special Note Section Checkbox */}
              <div className="customizer-check-card">
                <label
                  className="customizer-checkbox-row"
                  htmlFor="c-show-special-note"
                >
                  <input
                    id="c-show-special-note"
                    type="checkbox"
                    checked={showSpecialNote}
                    onChange={(e) => setShowSpecialNote(e.target.checked)}
                    disabled={isSaving}
                  />
                  <span>Show Special Note at the very end (with audio)</span>
                </label>
                {showSpecialNote && (
                  <div className="customizer-subfields">
                    <div className="form-group">
                      <label htmlFor="c-special-title">Special Note Title</label>
                      <input
                        id="c-special-title"
                        type="text"
                        value={specialTitle}
                        onChange={(e) => setSpecialTitle(e.target.value)}
                        placeholder="A Special Note For You"
                        disabled={isSaving}
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="c-special-message">Special Note Message</label>
                      <textarea
                        id="c-special-message"
                        rows={3}
                        value={specialMessage}
                        onChange={(e) => setSpecialMessage(e.target.value)}
                        placeholder="Write a heartfelt closing note..."
                        disabled={isSaving}
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="c-special-audio">
                        Special Note Audio File
                      </label>
                      <input
                        id="c-special-audio"
                        type="file"
                        accept="audio/*"
                        disabled={isSaving}
                        onChange={(e) =>
                          setSpecialAudioFile(e.target.files?.[0] || null)
                        }
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Optional Ending Video Section Checkbox */}
              <div className="customizer-check-card">
                <label className="customizer-checkbox-row" htmlFor="c-show-video">
                  <input
                    id="c-show-video"
                    type="checkbox"
                    checked={showVideo}
                    onChange={(e) => setShowVideo(e.target.checked)}
                    disabled={isSaving}
                  />
                  <span>Show Video at the end</span>
                </label>
                {showVideo && (
                  <div className="customizer-subfields">
                    <div className="form-group">
                      <label htmlFor="c-video-title">Video Title</label>
                      <input
                        id="c-video-title"
                        type="text"
                        value={videoTitle}
                        onChange={(e) => setVideoTitle(e.target.value)}
                        placeholder="A Special Video For You"
                        disabled={isSaving}
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="c-video-file">
                        Upload Video File (also editable on Video page)
                      </label>
                      <input
                        id="c-video-file"
                        type="file"
                        accept="video/*"
                        disabled={isSaving}
                        onChange={(e) =>
                          setVideoFile(e.target.files?.[0] || null)
                        }
                      />
                    </div>
                  </div>
                )}
              </div>

              {saveError && (
                <div className="auth-alert auth-alert-error" role="alert">
                  <span>{saveError}</span>
                </div>
              )}

              <div className="customizer-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleCopyLink}
                  disabled={isSaving}
                >
                  {copied ? "✓ Link Copied!" : "🔗 Share Link"}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleReset}
                  disabled={isSaving}
                >
                  Reset Defaults
                </button>
                <button type="submit" className="btn-primary" disabled={isSaving}>
                  {isSaving ? (
                    <span className="btn-loader-wrap">
                      <span className="api-spinner" aria-hidden="true" />
                      <span>{uploadStatus || "Saving..."}</span>
                    </span>
                  ) : (
                    "Save & Apply"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
