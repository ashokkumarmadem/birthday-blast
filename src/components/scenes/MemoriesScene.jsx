import React, { useState, useRef, useLayoutEffect, useEffect } from "react";
import HTMLFlipBook from "react-pageflip";
import { BIRTHDAY } from "../../config/birthdayData";
import {
  fetchUserBookImages,
  uploadUserBookImage,
  fetchUserBookAudio,
  uploadUserBookAudio,
  deleteUserBookAudio,
  saveBookSettings,
  normalizeUsername,
  isValidUsername,
} from "../../utils/bookApi";
import { pageFlipSound, pop, getDummyBookAudioUrl } from "../../utils/audio";
import { burst } from "../../utils/fx";

const LEGACY_BOOK_CAPTIONS = new Set([
  "The start of an unforgettable journey",
  "Laughter, magic, and sweet moments",
  "Adventures in our favourite places",
  "To all the memories we haven't made yet",
  "Every smile here tells a story",
  "Little moments that mean everything",
  "Sunshine, late nights, and endless laughs",
  "Frozen in time, cherished forever",
  "The best days are the ones spent together",
  "A chapter full of warmth and joy",
  "Golden hours and happy hearts",
  "Thankful for every memory with you",
  "Where good times turn into lifelong stories",
  "Pure happiness captured in a single frame",
  "Still smiling every time we look at this",
  "Moments worth reliving a hundred times",
  "Here's to more chaos and inside jokes",
  "A little piece of our favourite day",
  "Nothing beats memories made together",
  "Forever grateful for days like this",
]);

const FRIENDS_BOOK_CAPTIONS = [
  "Always bringing good vibes & real smiles 😊✨",
  "A true friend who turns ordinary days into gold 🌟🙌",
  "Grateful for your kindness and steady support 🙏💛",
  "Nobody brings everyone together quite like you 🎉🤝",
  "Good times, real talks, and unforgettable laughs 😄☕",
  "Respect for the hustle and the big heart behind it 💪✨",
  "Every hangout is brighter with your energy around 🔥🎈",
  "A rare soul who always keeps it 100% genuine 💯🌻",
  "Cheers to inside jokes that never get old 😂🥂",
  "Thankful for every mile, memory & milestone together 🌍📸",
  "You make everyone around you feel truly valued 🤗💫",
  "Here's to loyalty, laughter, and lifelong friendship 🤜🤛⭐",
  "Moments worth celebrating again and again 🎊🌈",
  "Your positivity lights up every room you walk into ☀️😄",
  "Always proud of the incredible person you are 🏆👏",
  "Real friendship captured in a single frame 📷💙",
  "Still smiling every time this memory pops up 😊🎞️",
  "One of the most thoughtful, dependable friends around 🙌💎",
  "Wishing you a path full of wins, peace & joy 🚀🍀",
  "Here's to many more epic chapters & great company 📖🎂",
];

const LOVE_BOOK_CAPTIONS = [
  "Every moment with you feels like home ❤️✨",
  "My favourite place in the world is right next to you 💕🌹",
  "Still getting butterflies every time you smile 🥰💫",
  "You turn ordinary days into my favourite love story 💖📖",
  "Forever grateful my heart found yours ❤️🫶",
  "Every laugh with you is a memory I never want to fade 😊💞",
  "You are the sweetest chapter of my entire life 🌷❤️",
  "Side by side, hand in hand, today and always 🤝💕",
  "Looking at you still feels like magic ✨💓",
  "Thank you for loving me in a thousand little ways 💛🌹",
  "With you, every mile and every minute is worth it 🌍❤️",
  "My heart's favourite view, captured in one frame 📸💘",
  "Here's to late-night talks and endless mornings together ☕💞",
  "You make life softer, warmer, and infinitely brighter ☀️❤️",
  "No matter how many years pass, I'd choose you again 💍✨",
  "A quiet little moment that means the whole world to me 🥰🌺",
  "Every memory with you is my favourite treasure 💎💓",
  "You are my today, my tomorrow, and everything in between 💖🌙",
  "Held in love, wrapped in laughter, made to last 💕🥂",
  "Here's to all our birthdays yet to come, together ❤️🎂",
];

const AUTO_GENERATED_CAPTIONS = new Set([
  ...LEGACY_BOOK_CAPTIONS,
  ...FRIENDS_BOOK_CAPTIONS,
  ...LOVE_BOOK_CAPTIONS,
]);

const DUMMY_PHOTO_POOL = [
  "https://images.unsplash.com/photo-1513151233558-d860c5398176?w=600&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1530103862676-de8c9debad1d?w=600&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1464349095431-e9a21285b5f3?w=600&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1527529482837-4698179dc6ce?w=600&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1513151233558-d860c5398176?w=600&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=600&auto=format&fit=crop&q=80",
];

function buildShuffledCaptions(source = FRIENDS_BOOK_CAPTIONS) {
  const arr = [...source];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildAlbumPages(count, savedImages = [], captionDeck = FRIENDS_BOOK_CAPTIONS) {
  const safeCount = Math.max(1, Math.min(50, Number.parseInt(count, 10) || 18));
  const byIndex = new Map();
  for (const img of savedImages) {
    if (img && Number.isInteger(img.index) && img.index >= 0) {
      byIndex.set(img.index, img);
    }
  }

  return Array.from({ length: safeCount }, (_, idx) => {
    const saved = byIndex.get(idx);
    const randomCaption = captionDeck[idx % captionDeck.length];
    const customCaption =
      saved?.caption && !AUTO_GENERATED_CAPTIONS.has(saved.caption)
        ? saved.caption
        : "";
    return {
      src: saved?.url || DUMMY_PHOTO_POOL[idx % DUMMY_PHOTO_POOL.length],
      caption: customCaption || randomCaption,
    };
  });
}

const DEFAULT_ALBUM_PHOTOS = buildAlbumPages(18, []);

// Hardcover Front or Back (Overhang leather-look binding)
const BookCover = React.forwardRef(({ title, subtitle, badge, isBack, name }, ref) => {
  return (
    <div
      className={`book-page book-cover ${isBack ? "book-cover-back" : "book-cover-front"}`}
      ref={ref}
      data-density="hard"
    >
      <div className="cover-spine-edge" />
      <div className="cover-border">
        <div className="cover-inner">
          <div className="cover-corner tl">❧</div>
          <div className="cover-corner tr">☙</div>
          <div className="cover-corner bl">❧</div>
          <div className="cover-corner br">☙</div>

          <div className="cover-ornament">✦ ✧ ✦</div>
          <h2 className="cover-title">{title}</h2>
          {name && <div className="cover-name">{name}</div>}
          {subtitle && <p className="cover-subtitle">{subtitle}</p>}
          <div className="cover-badge">
            {badge || (isBack ? "Cheers to Friendship 🥂" : "Friendship Edition ✨")}
          </div>
          <div className="cover-spine-hint">
            {isBack ? "✨ Relive memories anytime" : "📖 Grab corner or click to open"}
          </div>
        </div>
      </div>
    </div>
  );
});
BookCover.displayName = "BookCover";

// Interior Dedication / Note Page with warm vintage paper
const BookNotePage = React.forwardRef(({ title, text, quote, pageNum, isLeft }, ref) => {
  return (
    <div className={`book-page book-note-page ${isLeft ? "page-left" : "page-right"}`} ref={ref}>
      <div className="page-inner note-inner">
        <div className="note-ornament">✻ ✻ ✻</div>
        <h3 className="note-title">{title}</h3>
        <p className="note-body">{text}</p>
        {quote && <blockquote className="note-quote">"{quote}"</blockquote>}
        <div className="page-footer">
          <span className="page-num">{pageNum}</span>
        </div>
      </div>
    </div>
  );
});
BookNotePage.displayName = "BookNotePage";

// Interior Photo Page with authentic Polaroid frame and photo corner mounts
const BookPhotoPage = React.forwardRef(({ photo, caption, pageNum, isLeft, onUploadClick, photoIndex, canEdit, showText = true }, ref) => {
  return (
    <div className={`book-page book-photo-page ${isLeft ? "page-left" : "page-right"}`} ref={ref}>
      <div className="page-inner">
        <div className="page-photo-frame">
          <div className="photo-corner-mount tl" />
          <div className="photo-corner-mount tr" />
          <div className="photo-corner-mount bl" />
          <div className="photo-corner-mount br" />
          <img
            src={photo}
            alt={caption || `Memory page ${pageNum}`}
            className="page-photo"
            draggable={false}
          />
          {canEdit && (
            <button
              className="page-change-photo-btn"
              title="Upload custom photo"
              onClick={(e) => {
                e.stopPropagation();
                onUploadClick(photoIndex);
              }}
            >
              📷 Change photo
            </button>
          )}
        </div>
        {showText && (
          <div className="page-caption-box">
            <p className="page-caption">{caption}</p>
          </div>
        )}
        <div className="page-footer">
          <span className="page-num">{pageNum}</span>
        </div>
      </div>
    </div>
  );
});
BookPhotoPage.displayName = "BookPhotoPage";

const PAGE_RATIO = 320 / 460; // page width / height
const FLIP_MS = 950;

const SIDEWAYS_MAX_WIDTH = 600; // phones held upright show the open book turned sideways
const SWIPE_PX = 40;

// Fit the book into the measured area: a two-page spread when there is room,
// otherwise one large page. `spread` forces the two-page layout.
function fitBook(area, spread = false) {
  if (!area) return null;
  const w = area.width - 8;
  const h = area.height - 8;
  const spreadPage = Math.min(w / 2, h * PAGE_RATIO);
  const singlePage = Math.min(w, h * PAGE_RATIO);
  const portrait = !spread && singlePage > spreadPage * 1.25;
  const pageWidth = Math.floor(portrait ? singlePage : spreadPage);
  if (pageWidth < 120) return null;
  return { portrait, pageWidth, pageHeight: Math.floor(pageWidth / PAGE_RATIO) };
}

export default function MemoriesScene({
  hidden,
  ref,
  username = "superstar",
  role = "user",
  soundOn = true,
  birthdayName,
  customPhotos,
  onUpdatePhotos,
  onComplete,
}) {
  const isAdmin = role === "admin";
  const basePhotos =
    customPhotos && customPhotos.some((p) => p.src)
      ? customPhotos
      : DEFAULT_ALBUM_PHOTOS;

  const activeUsername = normalizeUsername(username) || "superstar";
  const [statusMessage, setStatusMessage] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);
  const [pageCountInput, setPageCountInput] = useState(18);
  const [showText, setShowText] = useState(true);
  const [isLove, setIsLove] = useState(false);
  const [pendingAudioFile, setPendingAudioFile] = useState(null);
  const [savedImages, setSavedImages] = useState([]);
  const [friendsCaptionDeck] = useState(() => buildShuffledCaptions(FRIENDS_BOOK_CAPTIONS));
  const [loveCaptionDeck] = useState(() => buildShuffledCaptions(LOVE_BOOK_CAPTIONS));
  const [photosList, setPhotosList] = useState(() =>
    buildAlbumPages(18, [], friendsCaptionDeck)
  );
  const [audioTrack, setAudioTrack] = useState(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [flipState, setFlipState] = useState("read");
  const [area, setArea] = useState(null);
  const [rotateHint, setRotateHint] = useState(true);
  const flipBookRef = useRef(null);
  const areaRef = useRef(null);
  const fileInputRef = useRef(null);
  const audioInputRef = useRef(null);
  const audioElRef = useRef(null);
  const targetPhotoIndexRef = useRef(null);
  const onUpdatePhotosRef = useRef(onUpdatePhotos);

  useEffect(() => {
    onUpdatePhotosRef.current = onUpdatePhotos;
  }, [onUpdatePhotos]);

  // Fetch images, pageCount, and audio ONCE per activeUsername (prevents polling loop)
  useEffect(() => {
    if (!isValidUsername(activeUsername)) return;
    let cancelled = false;

    const loadMedia = async () => {
      setIsSyncing(true);
      setStatusMessage(`Loading @${activeUsername}...`);
      try {
        const [imgData, audioData] = await Promise.all([
          fetchUserBookImages(activeUsername),
          fetchUserBookAudio(activeUsername).catch(() => ({ audio: [] })),
        ]);
        if (cancelled) return;

        const remoteImages = imgData.images || [];
        const maxSavedIndex = remoteImages.reduce(
          (max, img) => Math.max(max, img.index ?? -1),
          -1
        );
        const resolvedCount =
          imgData.pageCount || Math.max(18, maxSavedIndex + 1);
        const nextIsLove = Boolean(imgData.isLove);
        const activeDeck = nextIsLove ? loveCaptionDeck : friendsCaptionDeck;

        const merged = buildAlbumPages(resolvedCount, remoteImages, activeDeck);
        setSavedImages(remoteImages);
        setPageCountInput(resolvedCount);
        setShowText(imgData.showText !== undefined ? Boolean(imgData.showText) : true);
        setIsLove(nextIsLove);
        setPhotosList(merged);
        onUpdatePhotosRef.current?.(merged);
        setAudioTrack((audioData.audio || [])[0] || null);

        const count = remoteImages.length;
        setStatusMessage(
          count > 0
            ? `${count} saved photo${count === 1 ? "" : "s"} · ${resolvedCount} pages`
            : `${resolvedCount} pages ready (dummy media shown)`
        );
      } catch (err) {
        if (!cancelled) {
          const fallback = buildAlbumPages(18, [], friendsCaptionDeck);
          setPhotosList(fallback);
          setStatusMessage(`Offline preview (${err.message})`);
        }
      } finally {
        if (!cancelled) {
          setIsSyncing(false);
        }
      }
    };

    loadMedia();
    return () => {
      cancelled = true;
    };
  }, [activeUsername, friendsCaptionDeck, loveCaptionDeck]);

  const effectiveAudioUrl = audioTrack?.url || getDummyBookAudioUrl();

  // Play custom or dummy background audio when memories scene is visible and sound is enabled
  useEffect(() => {
    const el = audioElRef.current;
    if (!el || !effectiveAudioUrl) return;
    if (!hidden && soundOn) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [hidden, soundOn, effectiveAudioUrl]);

  // Total pages: Front Cover + Note + Photos + Outro Note + Back Cover
  const totalPages = photosList.length + 4;

  // Measure the space the book may fill. Sizes of 0 (scene hidden) are ignored so the
  // book is not rebuilt every time the scene is shown again.
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      setArea((prev) =>
        prev && Math.abs(prev.width - r.width) < 2 && Math.abs(prev.height - r.height) < 2
          ? prev
          : { width: Math.round(r.width), height: Math.round(r.height) }
      );
    };
    if (!hidden) read();
    let timer = 0;
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(read, 150);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      clearTimeout(timer);
    };
  }, [hidden]);

  // Ask for the phone to be turned every time the memories scene opens.
  useLayoutEffect(() => {
    if (!hidden) setRotateHint(true);
  }, [hidden]);

  // On a phone held upright, lay the book out as a two-page spread across the screen's
  // length and turn it 90° so both pages show side by side.
  const sideways =
    !!area && area.width < area.height && window.innerWidth <= SIDEWAYS_MAX_WIDTH;
  const fit = sideways
    ? fitBook({ width: area.height, height: area.width }, true)
    : fitBook(area);
  // The library cannot change size after it starts, so a new size rebuilds the book on the same page.
  const bookKey = fit
    ? `${sideways ? "s" : fit.portrait ? "p" : "l"}-${fit.pageWidth}`
    : "none";

  // A closed hardcover sits on one half of a spread; slide it to the centre so the
  // book does not jump sideways as it opens or closes.
  const lastPage = totalPages - 1;
  const backCoverAlone = totalPages % 2 === 0;
  let shift = 0;
  if (fit && !fit.portrait && flipState !== "flipping") {
    if (currentPage === 0) shift = -fit.pageWidth / 2;
    else if (currentPage === lastPage && backCoverAlone) shift = fit.pageWidth / 2;
  }

  const handleFlip = (e) => {
    setHasInteracted(true);
    const newPage = e.data;
    const isCover = newPage === 0 || newPage === 1 || newPage >= totalPages - 2;
    pageFlipSound(isCover);
    setCurrentPage(newPage);

    if (newPage >= totalPages - 2) {
      onComplete?.();
    }
  };

  const flipPrev = () => {
    try {
      flipBookRef.current?.pageFlip()?.flipPrev();
    } catch (e) {}
  };

  const flipNext = () => {
    try {
      flipBookRef.current?.pageFlip()?.flipNext();
    } catch (e) {}
  };

  // The library reads pointer positions without knowing about the rotation, so in the
  // sideways book its own dragging is off and swipes and taps turn the pages instead.
  // The book's right-hand side points down the screen.
  const swipeRef = useRef(null);
  const handleSidewaysDown = (e) => {
    swipeRef.current = { x: e.clientX, y: e.clientY };
  };
  const handleSidewaysUp = (e) => {
    const start = swipeRef.current;
    swipeRef.current = null;
    if (!start || e.target.closest("button, .book-peel-hint")) return;
    const dy = e.clientY - start.y;
    if (Math.abs(dy) > SWIPE_PX && Math.abs(dy) > Math.abs(e.clientX - start.x)) {
      if (dy < 0) flipNext();
      else flipPrev();
      return;
    }
    const r = areaRef.current.getBoundingClientRect();
    if (e.clientY > r.top + r.height / 2) flipNext();
    else flipPrev();
  };

  const handleUploadClick = (index) => {
    if (!isAdmin) return;
    targetPhotoIndexRef.current = index;
    fileInputRef.current?.click();
  };

  const handleAudioFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !isAdmin) return;
    setPendingAudioFile(file);
    setStatusMessage(`Selected audio: ${file.name} (click Save Book)`);
  };

  const handleToggleShowText = async (e) => {
    const nextShowText = e.target.checked;
    setShowText(nextShowText);
    if (!isAdmin) return;
    setStatusMessage(nextShowText ? "Showing book text..." : "Hiding book text...");
    try {
      await saveBookSettings(activeUsername, undefined, nextShowText);
      setStatusMessage(nextShowText ? "Book text enabled" : "Book text hidden");
    } catch (err) {
      setStatusMessage(err.message || "Could not update text setting");
    }
  };

  const handleToggleLoveMode = async (e) => {
    const nextIsLove = e.target.checked;
    setIsLove(nextIsLove);
    const activeDeck = nextIsLove ? loveCaptionDeck : friendsCaptionDeck;
    const rebuilt = buildAlbumPages(pageCountInput, savedImages, activeDeck);
    setPhotosList(rebuilt);
    onUpdatePhotosRef.current?.(rebuilt);

    if (!isAdmin) return;
    setStatusMessage(nextIsLove ? "Switching to Love texts..." : "Switching to Friends texts...");
    try {
      await saveBookSettings(activeUsername, undefined, undefined, nextIsLove);
      setStatusMessage(nextIsLove ? "Love texts enabled ❤️" : "Friends texts enabled 🤝");
      pop();
    } catch (err) {
      setStatusMessage(err.message || "Could not update book theme");
    }
  };

  const handleBookFormSubmit = async (e) => {
    e.preventDefault();
    if (!isAdmin) return;

    const cleanCount = Math.max(1, Math.min(50, Number.parseInt(pageCountInput, 10) || 18));
    setIsSyncing(true);
    setStatusMessage("Saving book setup...");
    try {
      await saveBookSettings(activeUsername, cleanCount, showText, isLove);

      if (pendingAudioFile) {
        setStatusMessage(`Uploading audio ${pendingAudioFile.name}...`);
        const res = await uploadUserBookAudio(
          activeUsername,
          pendingAudioFile,
          0,
          pendingAudioFile.name
        );
        setAudioTrack(res.audio);
        setPendingAudioFile(null);
      }

      const activeDeck = isLove ? loveCaptionDeck : friendsCaptionDeck;
      const rebuilt = buildAlbumPages(cleanCount, savedImages, activeDeck);
      setPageCountInput(cleanCount);
      setPhotosList(rebuilt);
      onUpdatePhotosRef.current?.(rebuilt);
      if (currentPage >= cleanCount + 4) {
        setCurrentPage(0);
      }
      setStatusMessage(`Saved ${cleanCount} pages to @${activeUsername}`);
      pop();
    } catch (err) {
      setStatusMessage(err.message || "Could not save book settings");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRemoveAudio = async () => {
    if (!isAdmin || !audioTrack) return;
    setIsSyncing(true);
    setStatusMessage("Removing audio...");
    try {
      await deleteUserBookAudio(activeUsername, audioTrack.index ?? 0);
      setAudioTrack(null);
      setStatusMessage("Audio removed (dummy audio active)");
    } catch (err) {
      setStatusMessage(err.message || "Could not remove audio");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || targetPhotoIndexRef.current == null || !isAdmin) return;

    const targetIdx = targetPhotoIndexRef.current;
    const currentCaption = photosList[targetIdx]?.caption || "";

    setIsSyncing(true);
    setStatusMessage(`Uploading page ${targetIdx + 1} to @${activeUsername}...`);

    try {
      const result = await uploadUserBookImage(
        activeUsername,
        file,
        targetIdx,
        currentCaption
      );
      const updated = [...photosList];
      updated[targetIdx] = {
        ...updated[targetIdx],
        src: result.image.url,
        caption: result.image.caption || currentCaption,
      };
      setSavedImages((prev) => [
        ...prev.filter((item) => item.index !== targetIdx),
        result.image,
      ]);
      setPhotosList(updated);
      onUpdatePhotosRef.current?.(updated);
      setStatusMessage(`Saved page ${targetIdx + 1} to @${activeUsername}`);
      pop();
      burst(window.innerWidth / 2, window.innerHeight / 2, 45, 9);
    } catch (err) {
      setStatusMessage(err.message || "Photo upload failed");
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <section
      ref={ref}
      className="scene"
      id="memories"
      data-tone="teal"
      hidden={hidden}
    >
      {isAdmin && (
        <>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={handleFileChange}
          />
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*"
            style={{ display: "none" }}
            onChange={handleAudioFileChange}
          />
        </>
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

      {sideways && rotateHint && (
        <div className="rotate-hint" role="dialog" aria-labelledby="rotate-hint-title">
          <svg className="rotate-hint-phone" viewBox="0 0 64 64" aria-hidden="true">
            <rect x="18" y="6" width="28" height="52" rx="5" />
            <path d="M28 51h8" />
          </svg>
          <h2 id="rotate-hint-title">Please rotate your phone</h2>
          <p>The memory book opens sideways so you can see both pages at once.</p>
          <button className="rotate-hint-btn" onClick={() => setRotateHint(false)}>
            Open the book
          </button>
        </div>
      )}

      <div className="copy sr-only">
        <p className="eyebrow rise" style={{ "--i": 0 }}>
          From the album
        </p>
        <h1 className="rise" style={{ "--i": 1 }} tabIndex={-1}>
          Our Memory Book
        </h1>
        <p className="lede rise" style={{ "--i": 2 }}>
          An open album of our dearest memories. Drag or click the page corners to turn through the pages!
        </p>
      </div>

      <div className="stage" data-gesture="true">
        <div className="flipbook-stage-wrapper">
          {isAdmin ? (
            <form className="book-user-bar" onSubmit={handleBookFormSubmit}>
              <span className="book-user-label">@{activeUsername}</span>
              <label htmlFor="book-pages-input" className="book-user-field">
                <span>Pages:</span>
                <input
                  id="book-pages-input"
                  type="number"
                  min={1}
                  max={50}
                  className="book-pages-input"
                  value={pageCountInput}
                  onChange={(e) => setPageCountInput(e.target.value)}
                  disabled={isSyncing}
                />
              </label>
              <label htmlFor="book-show-text" className="book-user-check">
                <input
                  id="book-show-text"
                  type="checkbox"
                  checked={showText}
                  onChange={handleToggleShowText}
                  disabled={isSyncing}
                />
                <span>Show Text</span>
              </label>
              <label htmlFor="book-love-mode" className="book-user-check">
                <input
                  id="book-love-mode"
                  type="checkbox"
                  checked={isLove}
                  onChange={handleToggleLoveMode}
                  disabled={isSyncing}
                />
                <span>❤️ Love</span>
              </label>
              <button
                type="button"
                className="book-user-btn"
                disabled={isSyncing}
                onClick={() => audioInputRef.current?.click()}
              >
                🎵 {pendingAudioFile ? pendingAudioFile.name.slice(0, 14) : audioTrack ? "Change Audio" : "Audio File"}
              </button>
              <button
                type="submit"
                className="book-user-btn primary"
                disabled={isSyncing}
              >
                {isSyncing ? "Saving..." : "Save Book"}
              </button>
              {audioTrack && (
                <button
                  type="button"
                  className="book-user-btn"
                  disabled={isSyncing}
                  onClick={handleRemoveAudio}
                >
                  ✕ Audio
                </button>
              )}
              {(isSyncing || statusMessage) && (
                <span className="book-upload-status" role="status">
                  {isSyncing && <span className="api-spinner" aria-hidden="true" />}
                  <span>{statusMessage || "Loading..."}</span>
                </span>
              )}
            </form>
          ) : (
            isSyncing && (
              <div className="api-loader-pill" role="status">
                <span className="api-spinner" aria-hidden="true" />
                <span>Loading memories...</span>
              </div>
            )
          )}

          <div
            className={`flipbook-area${sideways ? " is-sideways" : ""}`}
            ref={areaRef}
            onPointerDown={sideways ? handleSidewaysDown : undefined}
            onPointerUp={sideways ? handleSidewaysUp : undefined}
          >
          {fit && (
          <div
            className="flipbook-container"
            style={{
              width: fit.portrait ? fit.pageWidth : fit.pageWidth * 2,
              height: fit.pageHeight,
              transform: sideways
                ? `translate(-50%, -50%) rotate(90deg) translateX(${shift}px)`
                : `translateX(${shift}px)`,
              transitionDuration: `${FLIP_MS}ms`,
            }}
          >
            {/* Ambient table shadow, only under the cover while the book is closed */}
            <div
              className={`book-table-shadow${
                shift < 0 ? " closed-front" : shift > 0 ? " closed-back" : ""
              }`}
            />

            {/* Corner peel hint indicator */}
            {!hasInteracted && currentPage === 0 && (
              <div className="book-peel-hint" onClick={flipNext}>
                <span>Turn page ↷</span>
              </div>
            )}

            <HTMLFlipBook
              key={bookKey}
              ref={flipBookRef}
              width={fit.pageWidth}
              height={fit.pageHeight}
              size="fixed"
              minWidth={fit.pageWidth}
              maxWidth={fit.pageWidth}
              minHeight={fit.pageHeight}
              maxHeight={fit.pageHeight}
              maxShadowOpacity={0.6}
              showCover={true}
              mobileScrollSupport={true}
              flippingTime={FLIP_MS}
              usePortrait={fit.portrait}
              useMouseEvents={!sideways}
              startPage={currentPage}
              showPageCorners={true}
              drawShadow={true}
              startZIndex={10}
              autoSize={false}
              className="memories-flipbook"
              style={{
                width: fit.portrait ? fit.pageWidth : fit.pageWidth * 2,
                height: fit.pageHeight,
              }}
              onFlip={handleFlip}
              onChangeState={(e) => setFlipState(e.data)}
            >
              {/* Page 0: Hardcover Front (Right) */}
              <BookCover
                title={isLove ? "Book of Love" : "Book of Memories"}
                name={birthdayName || BIRTHDAY.name}
                subtitle={
                  isLove
                    ? "A heartfelt love story & our favourite moments 💕"
                    : "A friendly tribute & unforgettable moments ✨"
                }
                badge={isLove ? "Love Edition ❤️" : "Friendship Edition ✨"}
                isBack={false}
              />

              {/* Page 1: Intro Dedication (Left) */}
              <BookNotePage
                title={
                  isLove
                    ? `To My Love, ${birthdayName || BIRTHDAY.name} ❤️`
                    : `To ${birthdayName || BIRTHDAY.name} 🌟`
                }
                text={
                  isLove
                    ? "Every moment with you feels like my favourite chapter. This book holds the little smiles, warm memories, and quiet magic that make me fall for you all over again. 💕"
                    : "Some people make every day brighter just by being themselves. This book is a small tribute to your kindness, good energy, and the unforgettable memories we've shared. 🙌"
                }
                quote={
                  isLove
                    ? "You are my today and all of my tomorrows. ❤️"
                    : "Real friends turn ordinary moments into stories worth keeping forever. ✨"
                }
                pageNum={1}
                isLeft={true}
              />

              {/* Inner Photo Pages */}
              {photosList.map((item, idx) => {
                const pageNum = idx + 2;
                const isLeft = pageNum % 2 !== 0;
                return (
                  <BookPhotoPage
                    key={`photo-${idx}`}
                    photo={item.src}
                    caption={item.caption}
                    pageNum={pageNum}
                    isLeft={isLeft}
                    canEdit={isAdmin}
                    onUploadClick={handleUploadClick}
                    photoIndex={idx}
                    showText={showText}
                  />
                );
              })}

              {/* Outro Dedication Page (Right) */}
              <BookNotePage
                title={isLove ? "Forever Yours ❤️" : "Cheers to You! 🥂"}
                text={
                  isLove
                    ? "Thank you for filling my days with warmth, laughter, and unconditional love. Here's to countless more adventures, late-night talks, and birthdays side by side. 🥂💕"
                    : "Thank you for being someone everyone can laugh with, count on, and appreciate. Wishing you a year packed with bold wins, peace, and endless smiles! 🚀"
                }
                quote={
                  isLove
                    ? "No matter how many pages we turn, you will always be my favourite story. 🌹"
                    : "Here's to a wonderful friend — may the best chapters still be ahead! 🎉"
                }
                pageNum={photosList.length + 2}
                isLeft={false}
              />

              {/* Page Last: Hardcover Back (Left) */}
              <BookCover
                title={isLove ? "Happy Birthday, My Love! 🎂" : "Happy Birthday! 🎂"}
                name={birthdayName || BIRTHDAY.name}
                subtitle={
                  isLove
                    ? "Forever yours, with all my heart ❤️✨"
                    : "With sincere gratitude & best wishes 🙏✨"
                }
                badge={isLove ? "Always & Forever 💕" : "Cheers to Friendship 🥂"}
                isBack={true}
              />
            </HTMLFlipBook>
          </div>
          )}
          </div>

          <div className="flipbook-controls">
            <button
              className="link-btn flip-btn"
              onClick={flipPrev}
              disabled={currentPage === 0}
              aria-label="Previous page"
            >
              ← Previous
            </button>
            <span className="flip-page-indicator" aria-live="polite">
              {currentPage === 0
                ? "Cover (Front)"
                : currentPage >= totalPages - 1
                ? "Cover (Back)"
                : fit?.portrait
                ? `Page ${currentPage} of ${totalPages - 2}`
                : `Pages ${currentPage}–${Math.min(currentPage + 1, totalPages - 2)} of ${totalPages - 2}`}
            </span>
            <button
              className="link-btn flip-btn"
              onClick={flipNext}
              disabled={currentPage >= totalPages - 1}
              aria-label="Next page"
            >
              Next →
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
