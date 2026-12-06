import { useState } from "react";
import {
  checkUserExists,
  normalizeUsername,
  isValidUsername,
} from "../utils/bookApi";
import { tapChime } from "../utils/audio";

export default function EntryScreen({
  initialUsername = "",
  initialError = "",
  onSuccess,
}) {
  const [username, setUsername] = useState(initialUsername);
  const [error, setError] = useState(initialError);
  const [isChecking, setIsChecking] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const clean = normalizeUsername(username);
    setError("");

    if (!isValidUsername(clean)) {
      setError("Please enter a username.");
      return;
    }

    setIsChecking(true);
    try {
      const result = await checkUserExists(clean);
      tapChime();
      onSuccess(
        result.user || {
          username: result.username,
          role: result.role || "user",
          bookKey: result.bookKey || result.username,
          name: result.username,
        }
      );
    } catch (err) {
      setError(err?.message || "Invalid or unknown username.");
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <main className="auth-screen" data-tone="dark">
      <div className="auth-card">
        <p className="auth-eyebrow">Memory Book Access</p>
        <h1 className="auth-title">Enter Your Username</h1>
        <p className="auth-subtitle">
          Enter your assigned username to open the birthday book.
        </p>

        <form onSubmit={handleSubmit} className="auth-form">
          <div className="auth-field">
            <label htmlFor="entry-username">Username</label>
            <div className="auth-input-wrap">
              <span className="auth-at">@</span>
              <input
                id="entry-username"
                type="text"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setError("");
                }}
                placeholder="e.g. ashok"
                autoComplete="username"
                autoFocus
                disabled={isChecking}
              />
            </div>
          </div>

          {error && (
            <div className="auth-alert auth-alert-error" role="alert">
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            className="auth-submit-btn"
            disabled={isChecking || !username.trim()}
          >
            {isChecking ? (
              <span className="btn-loader-wrap">
                <span className="api-spinner" aria-hidden="true" />
                <span>Checking with server...</span>
              </span>
            ) : (
              "Open Book →"
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
