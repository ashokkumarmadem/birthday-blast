import { useState } from "react";
import { DEFAULT_BIRTHDAY, generateShareUrl, saveBirthdayData } from "../config/birthdayData";
import { normalizeUsername } from "../utils/bookApi";
import { tapChime, pop } from "../utils/audio";
import { burst } from "../utils/fx";

export default function CustomizerModal({ birthdayData, onUpdateBirthdayData }) {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const [username, setUsername] = useState(
    birthdayData.username || DEFAULT_BIRTHDAY.username
  );
  const [name, setName] = useState(birthdayData.name);
  const [from, setFrom] = useState(birthdayData.from);
  const [age, setAge] = useState(birthdayData.age ?? "");
  const [prizeTitle, setPrizeTitle] = useState(birthdayData.prize?.title || "");
  const [prizeText, setPrizeText] = useState(birthdayData.prize?.text || "");
  const [wishesText, setWishesText] = useState(
    birthdayData.wishes ? birthdayData.wishes.join(", ") : ""
  );
  const [letterText, setLetterText] = useState(
    birthdayData.letter ? birthdayData.letter.join("\n\n") : ""
  );

  const handleOpen = () => {
    tapChime();
    setUsername(birthdayData.username || DEFAULT_BIRTHDAY.username);
    setName(birthdayData.name);
    setFrom(birthdayData.from);
    setAge(birthdayData.age ?? "");
    setPrizeTitle(birthdayData.prize?.title || "");
    setPrizeText(birthdayData.prize?.text || "");
    setWishesText(birthdayData.wishes ? birthdayData.wishes.join(", ") : "");
    setLetterText(birthdayData.letter ? birthdayData.letter.join("\n\n") : "");
    setIsOpen(true);
  };

  const handleSave = (e) => {
    e.preventDefault();
    const cleanUsername =
      normalizeUsername(username) ||
      normalizeUsername(name) ||
      DEFAULT_BIRTHDAY.username;
    const updated = {
      ...birthdayData,
      username: cleanUsername,
      name: name.trim() || DEFAULT_BIRTHDAY.name,
      from: from.trim() || DEFAULT_BIRTHDAY.from,
      age: age === "" ? null : parseInt(age, 10),
      wishes: wishesText
        .split(",")
        .map((w) => w.trim())
        .filter(Boolean),
      prize: {
        title: prizeTitle.trim() || DEFAULT_BIRTHDAY.prize.title,
        text: prizeText.trim() || DEFAULT_BIRTHDAY.prize.text,
      },
      letter: letterText
        .split("\n\n")
        .map((p) => p.trim())
        .filter(Boolean),
    };

    if (updated.wishes.length === 0) {
      updated.wishes = DEFAULT_BIRTHDAY.wishes;
    }
    if (updated.letter.length === 0) {
      updated.letter = DEFAULT_BIRTHDAY.letter;
    }

    saveBirthdayData(updated);
    onUpdateBirthdayData(updated);
    pop();
    burst(window.innerWidth / 2, window.innerHeight / 2, 50, 9);
    setIsOpen(false);
  };

  const handleCopyLink = () => {
    tapChime();
    const cleanUsername =
      normalizeUsername(username) ||
      normalizeUsername(name) ||
      DEFAULT_BIRTHDAY.username;
    const currentData = {
      username: cleanUsername,
      name,
      from,
      age: age === "" ? null : parseInt(age, 10),
      prize: { title: prizeTitle, text: prizeText },
    };
    const shareUrl = generateShareUrl(currentData);
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  };

  const handleReset = () => {
    setUsername(DEFAULT_BIRTHDAY.username);
    setName(DEFAULT_BIRTHDAY.name);
    setFrom(DEFAULT_BIRTHDAY.from);
    setAge(DEFAULT_BIRTHDAY.age);
    setPrizeTitle(DEFAULT_BIRTHDAY.prize.title);
    setPrizeText(DEFAULT_BIRTHDAY.prize.text);
    setWishesText(DEFAULT_BIRTHDAY.wishes.join(", "));
    setLetterText(DEFAULT_BIRTHDAY.letter.join("\n\n"));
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
              <div className="form-row two-cols">
                <div className="form-group">
                  <label htmlFor="c-name">Birthday Person's Name</label>
                  <input
                    id="c-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Maya"
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="c-age">Age (optional)</label>
                  <input
                    id="c-age"
                    type="number"
                    min="1"
                    max="150"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="e.g. 25"
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="c-username">
                  Book Username (Image Storage Folder)
                </label>
                <input
                  id="c-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. ashok (lowercase, letters/numbers/-/_)"
                />
              </div>

              <div className="form-group">
                <label htmlFor="c-from">From (Your Name / Relationship)</label>
                <input
                  id="c-from"
                  type="text"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  placeholder="e.g. your bestie"
                  required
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
                />
              </div>

              <div className="customizer-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleCopyLink}
                >
                  {copied ? "✓ Link Copied!" : "🔗 Share Link"}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleReset}
                >
                  Reset Defaults
                </button>
                <button type="submit" className="btn-primary">
                  Save & Apply
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
