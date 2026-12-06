import { useState } from "react";
import { createUserAccount, normalizeUsername } from "../utils/bookApi";
import { tapChime, pop } from "../utils/audio";

export default function CreateUserScreen({
  onUserCreated,
  onNavigateUsers,
  onNavigateEntry,
}) {
  const [adminUsername, setAdminUsername] = useState("");
  const [normalUsername, setNormalUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState("");
  const [createdResult, setCreatedResult] = useState(null);
  const [isCreating, setIsCreating] = useState(false);

  const cleanNormal = normalizeUsername(normalUsername || adminUsername);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    setIsCreating(true);
    try {
      const result = await createUserAccount({
        adminUsername,
        normalUsername,
        name: displayName,
      });
      pop();
      setCreatedResult(result.user);
      setAdminUsername("");
      setNormalUsername("");
      setDisplayName("");
    } catch (err) {
      setError(err?.message || "Failed to create user.");
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <main className="auth-screen" data-tone="dark">
      <div className="auth-card">
        <p className="auth-eyebrow">Admin Setup Route</p>
        <h1 className="auth-title">Create Book Users</h1>
        <p className="auth-subtitle">
          Set an <strong>Admin</strong> username (upload &amp; edit access) and a{" "}
          <strong>Normal</strong> username (view-only recipient).
        </p>

        <form onSubmit={handleSubmit} className="auth-form">
          <div className="auth-field">
            <label htmlFor="create-admin-username">Admin Username</label>
            <div className="auth-input-wrap">
              <span className="auth-at">@</span>
              <input
                id="create-admin-username"
                type="text"
                value={adminUsername}
                onChange={(e) => {
                  setAdminUsername(e.target.value);
                  setError("");
                }}
                placeholder="e.g. ashok-admin"
                autoFocus
                disabled={isCreating}
              />
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="create-normal-username">Normal (Child) Username</label>
            <div className="auth-input-wrap">
              <span className="auth-at">@</span>
              <input
                id="create-normal-username"
                type="text"
                value={normalUsername}
                onChange={(e) => {
                  setNormalUsername(e.target.value);
                  setError("");
                }}
                placeholder="e.g. priya"
                disabled={isCreating}
              />
            </div>
            {cleanNormal && (
              <span className="auth-hint ok">
                Shared storage folder: books/{cleanNormal}/
              </span>
            )}
          </div>

          <div className="auth-field">
            <label htmlFor="create-display-name">
              Book Recipient Name <span className="auth-optional">(optional)</span>
            </label>
            <div className="auth-input-wrap">
              <input
                id="create-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Priya Sharma"
                disabled={isCreating}
              />
            </div>
          </div>

          {error && (
            <div className="auth-alert auth-alert-error" role="alert">
              <span>{error}</span>
            </div>
          )}

          {createdResult && (
            <div className="auth-alert auth-alert-success" role="status">
              <span>
                Created folder for <strong>{createdResult.name}</strong>!
                <br />
                Admin: <code>@{createdResult.adminUsername}</code> · Normal:{" "}
                <code>@{createdResult.normalUsername}</code>
              </span>
              <button
                type="button"
                className="auth-inline-action"
                onClick={() => {
                  tapChime();
                  onUserCreated(createdResult);
                }}
              >
                Open Book as Admin (@{createdResult.adminUsername}) →
              </button>
            </div>
          )}

          <button
            type="submit"
            className="auth-submit-btn"
            disabled={isCreating}
          >
            {isCreating ? (
              <span className="btn-loader-wrap">
                <span className="api-spinner" aria-hidden="true" />
                <span>Creating users...</span>
              </span>
            ) : (
              "Create Admin & Normal Users"
            )}
          </button>
        </form>

        <div className="auth-footer">
          <button
            type="button"
            className="auth-link-btn"
            onClick={() => {
              tapChime();
              onNavigateEntry();
            }}
          >
            ← Entry Screen
          </button>
          <button
            type="button"
            className="auth-link-btn"
            onClick={() => {
              tapChime();
              onNavigateUsers();
            }}
          >
            Manage Users →
          </button>
        </div>
      </div>
    </main>
  );
}
