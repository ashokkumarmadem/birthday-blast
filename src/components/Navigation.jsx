import { useState, useEffect } from "react";
import { getNextLabel } from "../config/birthdayData";
import { centre } from "../utils/fx";
import { tapChime, onSongStateChange } from "../utils/audio";

export default function Navigation({
  sceneNames,
  birthdayData,
  currentIndex,
  currentTone,
  doneMap,
  soundOn,
  username,
  isAdmin = false,
  onSwitchUser,
  onManageUsers,
  onCreateUser,
  onToggleSound,
  onGo,
  onNext,
  onBack,
}) {
  const [isPlayingSong, setIsPlayingSong] = useState(false);

  useEffect(() => {
    return onSongStateChange((playing) => {
      setIsPlayingSong(playing);
    });
  }, []);

  const currentScene = sceneNames[currentIndex];
  const canSkip =
    ["cake", "gift", "scratch", "arrow", "letter"].includes(currentScene) &&
    !doneMap[currentScene];
  const nextLabel = canSkip ? "Skip" : getNextLabel(currentScene, birthdayData);

  return (
    <>
      <div className="chrome" id="top" data-tone={currentTone}>
        <div id="bars">
          {sceneNames.map((name, i) => {
            const isSeen = i < currentIndex;
            const isNow = i === currentIndex;
            let barClass = "bar";
            if (isSeen) barClass += " seen";
            if (isNow) barClass += " now";

            return (
              <button
                key={name}
                className={barClass}
                aria-label={`Go to screen ${i + 1} of ${sceneNames.length}`}
                aria-current={isNow ? "step" : undefined}
                onClick={(e) => {
                  tapChime();
                  const [x, y] = centre(e.currentTarget);
                  onGo(i, x, y);
                }}
              >
                <i />
              </button>
            );
          })}
        </div>

        <div className="top-bar-row">
          <div className="top-left-controls">
            {isAdmin && username && (
              <>
                <button
                  type="button"
                  className="user-nav-pill"
                  title="Switch user"
                  onClick={() => {
                    tapChime();
                    onSwitchUser?.();
                  }}
                >
                  <span>@{username} (Admin)</span>
                  <span className="user-nav-sep">·</span>
                  <span>Switch</span>
                </button>
                <button
                  type="button"
                  className="user-nav-pill subtle"
                  title="Manage, edit, and delete users"
                  onClick={() => {
                    tapChime();
                    onManageUsers?.();
                  }}
                >
                  Manage Users
                </button>
                <button
                  type="button"
                  className="user-nav-pill subtle"
                  title="Create new admin & normal user"
                  onClick={() => {
                    tapChime();
                    onCreateUser?.();
                  }}
                >
                  + Create Users
                </button>
              </>
            )}
          </div>

          <div className="top-right-controls">
            {isPlayingSong && (
              <div className="music-pill" title="Playing Birthday Song">
                <span className="equalizer-bar bar1" />
                <span className="equalizer-bar bar2" />
                <span className="equalizer-bar bar3" />
                <span className="music-label">Song</span>
              </div>
            )}

            <button
              className="icon-btn"
              id="sound"
              aria-label="Sound"
              aria-pressed={soundOn}
              onClick={() => {
                tapChime();
                onToggleSound();
              }}
            >
              <svg viewBox="0 0 24 24">
                <path d="M4 9.500v5h4l5 4.500v-14l-5 4.500z" />
                <path className="waves" d="M16.500 8.500a5 5 0 0 1 0 7M19 6a8.500 8.500 0 0 1 0 12" />
                <path className="mute" d="M17 9.500l5 5M22 9.500l-5 5" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div className="chrome" id="bottom" data-tone={currentTone}>
        <button
          className={`icon-btn ${currentIndex === 0 ? "gone" : ""}`}
          id="back"
          aria-label="Previous screen"
          onClick={(e) => {
            tapChime();
            onBack(e);
          }}
        >
          <svg viewBox="0 0 24 24">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>

        <button
          id="next"
          className={canSkip ? "quiet" : ""}
          onClick={(e) => {
            tapChime();
            onNext(e);
          }}
        >
          <span id="next-label">{nextLabel}</span>
          <svg viewBox="0 0 24 24">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </div>
    </>
  );
}
