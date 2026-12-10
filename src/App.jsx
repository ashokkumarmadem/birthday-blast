import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  getActiveScenes,
  SCENE_TONES,
  DEFAULT_BIRTHDAY,
  loadBirthdayData,
  saveBirthdayData,
} from "./config/birthdayData";
import {
  checkUserExists,
  fetchUserPersonalize,
  normalizeUsername,
  isValidUsername,
} from "./utils/bookApi";
import { ensureAudio, setSound, isSoundOn, whoosh } from "./utils/audio";
import { centre } from "./utils/fx";
import Navigation from "./components/Navigation";
import FxCanvas from "./components/FxCanvas";
import CustomizerModal from "./components/CustomizerModal";
import EntryScreen from "./components/EntryScreen";
import CreateUserScreen from "./components/CreateUserScreen";
import UsersManageScreen from "./components/UsersManageScreen";
import WishPhotosScreen from "./components/WishPhotosScreen";

import IntroScene from "./components/scenes/IntroScene";
import CakeScene from "./components/scenes/CakeScene";
import GiftScene from "./components/scenes/GiftScene";
import MemoriesScene from "./components/scenes/MemoriesScene";
import ScratchScene from "./components/scenes/ScratchScene";
import ArrowScene from "./components/scenes/ArrowScene";
import LetterScene from "./components/scenes/LetterScene";
import GalleryScene from "./components/scenes/GalleryScene";
import FinaleScene from "./components/scenes/FinaleScene";
import SpecialNoteScene from "./components/scenes/SpecialNoteScene";
import VideoScene from "./components/scenes/VideoScene";

const CREATE_USER_ROUTE = "/admin/create-user";
const MANAGE_USERS_ROUTE = "/admin/users";
const WISHES_ROUTE_PREFIX = "/wishes/";

function extractWishShareId(pathname) {
  const clean = (pathname || "/").replace(/\/+$/, "") || "/";
  if (!clean.startsWith(WISHES_ROUTE_PREFIX)) return "";
  const slug = clean.slice(WISHES_ROUTE_PREFIX.length).trim();
  return /^[a-z0-9_-]+$/i.test(slug) ? slug.toLowerCase() : "";
}

function normalizeRoute(pathname) {
  const clean = (pathname || "/").replace(/\/+$/, "") || "/";
  if (
    clean === CREATE_USER_ROUTE ||
    clean === MANAGE_USERS_ROUTE ||
    clean === "/home"
  ) {
    return clean;
  }
  const wishShareId = extractWishShareId(clean);
  if (wishShareId) {
    return `${WISHES_ROUTE_PREFIX}${wishShareId}`;
  }
  return "/";
}

function getQueryParam(key) {
  return new URLSearchParams(window.location.search).get(key) || "";
}

function buildUserBirthdayData(user, remotePersonalize) {
  const p = remotePersonalize || user?.personalize || {};
  return {
    ...DEFAULT_BIRTHDAY,
    ...p,
    username: user?.bookKey || user?.username || DEFAULT_BIRTHDAY.username,
    name: p.name || user?.name || DEFAULT_BIRTHDAY.name,
  };
}

function HomeExperience({
  birthdayData,
  setBirthdayData,
  verifiedUser,
  onNavigate,
  onNavigateWishRoute,
}) {
  const isAdmin = verifiedUser?.role === "admin";
  const bookFolderUser =
    verifiedUser?.bookKey || birthdayData.username || DEFAULT_BIRTHDAY.username;

  const activeScenes = useMemo(
    () => getActiveScenes(birthdayData),
    [birthdayData.showGallery, birthdayData.showSpecialNote, birthdayData.showVideo]
  );

  const getInitialIndex = () => {
    const hash = window.location.hash.slice(1);
    const idx = activeScenes.indexOf(hash);
    return idx >= 0 ? idx : 0;
  };

  const [currentIndex, setCurrentIndex] = useState(getInitialIndex);
  const [doneMap, setDoneMap] = useState({});
  const [cakeTone, setCakeTone] = useState("dark");
  const [soundOn, setSoundOn] = useState(isSoundOn);
  const [resetKey, setResetKey] = useState(0);
  const [mediaRefreshKey, setMediaRefreshKey] = useState(0);

  useEffect(() => {
    if (currentIndex >= activeScenes.length) {
      setCurrentIndex(Math.max(0, activeScenes.length - 1));
    }
  }, [activeScenes.length, currentIndex]);

  const sceneRefs = useRef([]);
  const settleRef = useRef(null);
  const swipeRef = useRef(null);
  const isReducedMotion = useRef(false);

  useEffect(() => {
    isReducedMotion.current = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    const handleFirstInteraction = () => {
      ensureAudio();
    };
    window.addEventListener("pointerdown", handleFirstInteraction);
    window.addEventListener("keydown", handleFirstInteraction);

    return () => {
      window.removeEventListener("pointerdown", handleFirstInteraction);
      window.removeEventListener("keydown", handleFirstInteraction);
    };
  }, []);

  const currentSceneName = activeScenes[currentIndex] || "intro";
  const currentTone =
    currentSceneName === "cake" ? cakeTone : SCENE_TONES[currentSceneName];

  const go = useCallback(
    (targetIndex, x = window.innerWidth / 2, y = window.innerHeight / 2) => {
      if (
        targetIndex === currentIndex ||
        targetIndex < 0 ||
        targetIndex >= activeScenes.length
      ) {
        return;
      }

      if (settleRef.current) {
        settleRef.current();
      }

      const fromEl = sceneRefs.current[currentIndex];
      const toEl = sceneRefs.current[targetIndex];
      const forward = targetIndex > currentIndex;
      whoosh(forward);

      if (toEl) {
        toEl.hidden = false;
        toEl.scrollTop = 0;
        const title = toEl.querySelector("h1");
        if (title) title.focus({ preventScroll: true });
      }

      const nextSceneName = activeScenes[targetIndex];
      if (window.location.hash.slice(1) !== nextSceneName) {
        window.location.hash = nextSceneName;
      }

      if (isReducedMotion.current || !fromEl || !toEl) {
        if (fromEl) fromEl.hidden = true;
        setCurrentIndex(targetIndex);
        return;
      }

      const opts = {
        duration: 760,
        easing: "cubic-bezier(.65, 0, .25, 1)",
      };
      const small = `circle(0px at ${x}px ${y}px)`;
      const big = `circle(${
        Math.hypot(window.innerWidth, window.innerHeight) * 1.05
      }px at ${x}px ${y}px)`;

      const top = forward ? toEl : fromEl;
      const under = forward ? fromEl : toEl;

      top.style.zIndex = 3;
      under.style.zIndex = 2;

      const a = top.animate(
        [
          { clipPath: forward ? small : big },
          { clipPath: forward ? big : small },
        ],
        opts
      );

      const b = under.animate(
        forward
          ? [{ transform: "none" }, { transform: "scale(.92)" }]
          : [{ transform: "scale(.92)" }, { transform: "none" }],
        opts
      );

      const finishTransition = () => {
        settleRef.current = null;
        a.cancel();
        b.cancel();
        fromEl.hidden = true;
        top.style.zIndex = "";
        under.style.zIndex = "";
        setCurrentIndex(targetIndex);
      };

      settleRef.current = finishTransition;
      a.onfinish = () => {
        if (settleRef.current === finishTransition) finishTransition();
      };
    },
    [currentIndex, activeScenes]
  );

  const restart = () => {
    setDoneMap({});
    setCakeTone("dark");
    setResetKey((k) => k + 1);
    go(0);
  };

  const handleNext = (e) => {
    if (currentIndex === activeScenes.length - 1) {
      restart();
      return;
    }
    const [x, y] = centre(e.currentTarget);
    go(currentIndex + 1, x, y);
  };

  const handleBack = (e) => {
    const [x, y] = centre(e.currentTarget);
    go(currentIndex - 1, x, y);
  };

  const handleToggleSound = () => {
    const nextState = !soundOn;
    setSound(nextState);
    setSoundOn(nextState);
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (
        activeScenes[currentIndex] === "memories" ||
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }
      if (e.key === "ArrowRight") go(currentIndex + 1);
      if (e.key === "ArrowLeft") go(currentIndex - 1);
    };

    const handleHashChange = () => {
      const idx = activeScenes.indexOf(window.location.hash.slice(1));
      if (idx >= 0 && idx !== currentIndex) {
        go(idx);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("hashchange", handleHashChange);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("hashchange", handleHashChange);
    };
  }, [currentIndex, go, activeScenes]);

  const handlePointerDown = (e) => {
    if (
      e.target.closest("[data-gesture]") ||
      e.target.closest(".customizer-dialog") ||
      e.target.closest(".customizer-toggle-btn")
    ) {
      swipeRef.current = null;
    } else {
      swipeRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handlePointerUp = (e) => {
    if (!swipeRef.current) return;
    const dx = e.clientX - swipeRef.current.x;
    const dy = e.clientY - swipeRef.current.y;
    swipeRef.current = null;

    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      go(currentIndex + (dx < 0 ? 1 : -1));
    }
  };

  const markComplete = useCallback((sceneName) => {
    setDoneMap((prev) => ({ ...prev, [sceneName]: true }));
  }, []);

  const handleUpdatePhotos = useCallback(
    (newPhotos) => {
      setBirthdayData((prev) => ({ ...prev, photos: newPhotos }));
    },
    [setBirthdayData]
  );

  // Sync saved personalize data from backend once per bookFolderUser
  useEffect(() => {
    if (!isValidUsername(bookFolderUser)) return;
    let cancelled = false;

    fetchUserPersonalize(bookFolderUser)
      .then((res) => {
        if (cancelled) return;
        const p = res?.personalize;
        if (!p && !res?.name) return;
        setBirthdayData((prev) => {
          const updated = {
            ...DEFAULT_BIRTHDAY,
            ...prev,
            ...(p || {}),
            username: res.bookKey || bookFolderUser,
            name: p?.name || res.name || prev.name,
          };
          saveBirthdayData(updated);
          return updated;
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [bookFolderUser, setBirthdayData]);

  return (
    <div
      id="app"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      <IntroScene
        ref={(el) => (sceneRefs.current[0] = el)}
        hidden={currentIndex !== 0}
        birthdayData={birthdayData}
      />
      <CakeScene
        key={`cake-${resetKey}`}
        ref={(el) => (sceneRefs.current[1] = el)}
        hidden={currentIndex !== 1}
        username={bookFolderUser}
        birthdayData={birthdayData}
        onComplete={() => markComplete("cake")}
        onToneChange={setCakeTone}
        onOpenWishRoute={onNavigateWishRoute}
      />
      <GiftScene
        key={`gift-${resetKey}`}
        ref={(el) => (sceneRefs.current[2] = el)}
        hidden={currentIndex !== 2}
        customWishes={birthdayData.wishes}
        onComplete={() => markComplete("gift")}
      />
      <MemoriesScene
        key={`memories-${resetKey}`}
        ref={(el) => (sceneRefs.current[3] = el)}
        hidden={currentIndex !== 3}
        username={bookFolderUser}
        role={verifiedUser?.role || "user"}
        soundOn={soundOn}
        birthdayName={birthdayData.name}
        customPhotos={birthdayData.photos}
        onUpdatePhotos={handleUpdatePhotos}
        onComplete={() => markComplete("memories")}
      />
      <ScratchScene
        key={`scratch-${resetKey}`}
        ref={(el) => (sceneRefs.current[4] = el)}
        hidden={currentIndex !== 4}
        customPrize={birthdayData.prize}
        onComplete={() => markComplete("scratch")}
      />
      <ArrowScene
        key={`arrow-${resetKey}`}
        ref={(el) => (sceneRefs.current[5] = el)}
        hidden={currentIndex !== 5}
        username={bookFolderUser}
        role={verifiedUser?.role || "user"}
        soundOn={soundOn}
        onComplete={() => markComplete("arrow")}
      />
      <LetterScene
        key={`letter-${resetKey}`}
        ref={(el) => (sceneRefs.current[6] = el)}
        hidden={currentIndex !== 6}
        customLetter={birthdayData.letter}
        customFrom={birthdayData.from}
        onComplete={() => markComplete("letter")}
      />
      {(() => {
        const galleryIdx = activeScenes.indexOf("gallery");
        const finaleIdx = activeScenes.indexOf("finale");
        const specialNoteIdx = activeScenes.indexOf("specialNote");
        const videoIdx = activeScenes.indexOf("video");
        return (
          <>
            {galleryIdx >= 0 && (
              <GalleryScene
                key={`gallery-${resetKey}`}
                ref={(el) => (sceneRefs.current[galleryIdx] = el)}
                hidden={currentIndex !== galleryIdx}
                username={bookFolderUser}
                role={verifiedUser?.role || "user"}
                soundOn={soundOn}
                birthdayName={birthdayData.name}
                refreshKey={mediaRefreshKey}
                onComplete={() => markComplete("gallery")}
              />
            )}
            <FinaleScene
              key={`finale-${resetKey}`}
              ref={(el) => (sceneRefs.current[finaleIdx] = el)}
              hidden={currentIndex !== finaleIdx}
              birthdayData={birthdayData}
            />
            {specialNoteIdx >= 0 && (
              <SpecialNoteScene
                key={`special-${resetKey}`}
                ref={(el) => (sceneRefs.current[specialNoteIdx] = el)}
                hidden={currentIndex !== specialNoteIdx}
                username={bookFolderUser}
                role={verifiedUser?.role || "user"}
                soundOn={soundOn}
                birthdayData={birthdayData}
                refreshKey={mediaRefreshKey}
                onComplete={() => markComplete("specialNote")}
              />
            )}
            {videoIdx >= 0 && (
              <VideoScene
                key={`video-${resetKey}`}
                ref={(el) => (sceneRefs.current[videoIdx] = el)}
                hidden={currentIndex !== videoIdx}
                username={bookFolderUser}
                role={verifiedUser?.role || "user"}
                soundOn={soundOn}
                birthdayData={birthdayData}
                refreshKey={mediaRefreshKey}
                onComplete={() => markComplete("video")}
              />
            )}
          </>
        );
      })()}

      <Navigation
        sceneNames={activeScenes}
        birthdayData={birthdayData}
        currentIndex={currentIndex}
        currentTone={currentTone}
        doneMap={doneMap}
        soundOn={soundOn}
        username={verifiedUser?.username || birthdayData.username}
        isAdmin={isAdmin}
        onSwitchUser={() => onNavigate("/")}
        onManageUsers={() => onNavigate(MANAGE_USERS_ROUTE)}
        onCreateUser={() => onNavigate(CREATE_USER_ROUTE)}
        onToggleSound={handleToggleSound}
        onGo={go}
        onNext={handleNext}
        onBack={handleBack}
      />

      {isAdmin && (
        <CustomizerModal
          birthdayData={birthdayData}
          bookUsername={bookFolderUser}
          onUpdateBirthdayData={(updated) => {
            setBirthdayData(updated);
            setMediaRefreshKey((k) => k + 1);
          }}
        />
      )}

      <FxCanvas />
    </div>
  );
}

export default function App() {
  const [route, setRoute] = useState(() => normalizeRoute(window.location.pathname));
  const [birthdayData, setBirthdayData] = useState(loadBirthdayData);
  const [verifiedUser, setVerifiedUser] = useState(null);
  const [draftUsername, setDraftUsername] = useState(() =>
    normalizeUsername(getQueryParam("user") || getQueryParam("username"))
  );
  const [entryError, setEntryError] = useState("");
  const [checkingDirectHome, setCheckingDirectHome] = useState(
    () => normalizeRoute(window.location.pathname) === "/home"
  );

  const navigate = useCallback((to, { query = {}, hash = "", replace = false } = {}) => {
    const nextRoute = normalizeRoute(to);
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== "") {
        params.set(k, String(v));
      }
    }
    const qs = params.toString();
    const url = `${nextRoute}${qs ? `?${qs}` : ""}${hash ? `#${hash}` : ""}`;
    if (replace) {
      window.history.replaceState({}, "", url);
    } else {
      window.history.pushState({}, "", url);
    }
    setRoute(nextRoute);
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setRoute(normalizeRoute(window.location.pathname));
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (route !== "/home") {
      setCheckingDirectHome(false);
      return;
    }
    if (verifiedUser) {
      setCheckingDirectHome(false);
      return;
    }

    const candidate = normalizeUsername(
      getQueryParam("user") || getQueryParam("username") || birthdayData.username
    );

    if (!isValidUsername(candidate)) {
      setCheckingDirectHome(false);
      setEntryError("Please enter a valid username to open a book.");
      navigate("/", { replace: true });
      return;
    }

    let active = true;
    setCheckingDirectHome(true);
    checkUserExists(candidate)
      .then((res) => {
        if (!active) return;
        const user = res.user || {
          username: res.username,
          role: res.role || "user",
          bookKey: res.bookKey || res.username,
          name: res.username,
        };
        setVerifiedUser(user);
        const updated = buildUserBirthdayData(user, user.personalize);
        saveBirthdayData(updated);
        setBirthdayData(updated);
      })
      .catch((err) => {
        if (!active) return;
        setDraftUsername(candidate);
        setEntryError(err?.message || `Username '@${candidate}' could not be verified.`);
        navigate("/", { replace: true });
      })
      .finally(() => {
        if (active) setCheckingDirectHome(false);
      });

    return () => {
      active = false;
    };
  }, [route, verifiedUser, birthdayData.username, navigate]);

  const handleUserAuthenticated = useCallback(
    (user) => {
      setVerifiedUser(user);
      setEntryError("");
      const updated = buildUserBirthdayData(user, user.personalize);
      saveBirthdayData(updated);
      setBirthdayData(updated);
      navigate("/home", { query: { user: user.username }, hash: "intro" });
    },
    [navigate]
  );

  if (route === CREATE_USER_ROUTE) {
    return (
      <CreateUserScreen
        onUserCreated={handleUserAuthenticated}
        onNavigateUsers={() => navigate(MANAGE_USERS_ROUTE)}
        onNavigateEntry={() => {
          setEntryError("");
          navigate("/");
        }}
      />
    );
  }

  if (route === MANAGE_USERS_ROUTE) {
    return (
      <UsersManageScreen
        hasActiveAdmin={verifiedUser?.role === "admin"}
        onOpenUserBook={handleUserAuthenticated}
        onOpenWishRoute={(sharePath) => navigate(sharePath)}
        onUserUpdated={(updatedRecord) => {
          if (verifiedUser && updatedRecord?.bookKey === verifiedUser.bookKey) {
            setVerifiedUser((prev) => ({
              ...prev,
              username:
                prev.role === "admin"
                  ? updatedRecord.adminUsername || prev.username
                  : updatedRecord.normalUsername || prev.username,
              adminUsername: updatedRecord.adminUsername,
              normalUsername: updatedRecord.normalUsername,
              name: updatedRecord.name || prev.name,
            }));
          }
        }}
        onNavigateCreateUser={() => navigate(CREATE_USER_ROUTE)}
        onNavigateHome={() =>
          navigate("/home", {
            query: verifiedUser?.username ? { user: verifiedUser.username } : {},
            hash: "intro",
          })
        }
        onNavigateEntry={() => {
          setVerifiedUser(null);
          setEntryError("");
          navigate("/");
        }}
      />
    );
  }

  if (route.startsWith(WISHES_ROUTE_PREFIX)) {
    const shareId = extractWishShareId(route);
    return (
      <WishPhotosScreen
        shareId={shareId}
        canDelete={verifiedUser?.role === "admin"}
        onOpenBook={(normalUsername) => {
          navigate("/home", {
            query: normalUsername ? { user: normalUsername } : {},
            hash: "intro",
          });
        }}
        onNavigateHomeOrEntry={() => {
          if (verifiedUser?.username) {
            navigate("/home", {
              query: { user: verifiedUser.username },
              hash: "cake",
            });
          } else {
            navigate("/");
          }
        }}
      />
    );
  }

  if (route === "/home") {
    if (checkingDirectHome) {
      return (
        <main className="auth-screen" data-tone="dark">
          <div className="auth-card auth-loading">
            <p className="auth-eyebrow">Memory Book</p>
            <h1 className="auth-title">Verifying user...</h1>
            <p className="auth-subtitle">Checking your folder with the backend.</p>
          </div>
        </main>
      );
    }

    return (
      <HomeExperience
        birthdayData={birthdayData}
        setBirthdayData={setBirthdayData}
        verifiedUser={verifiedUser}
        onNavigateWishRoute={(sharePath) => navigate(sharePath)}
        onNavigate={(target) => {
          if (target === "/") {
            setVerifiedUser(null);
            setEntryError("");
          }
          navigate(target);
        }}
      />
    );
  }

  return (
    <EntryScreen
      initialUsername={draftUsername}
      initialError={entryError}
      onSuccess={handleUserAuthenticated}
    />
  );
}
