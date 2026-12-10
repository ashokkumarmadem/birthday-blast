import { useState, useEffect, useCallback } from "react";
import {
  listUsers,
  updateUserAccount,
  deleteUserAccount,
  fetchWishPhotos,
  normalizeUsername,
  isValidUsername,
} from "../utils/bookApi";
import { tapChime, pop } from "../utils/audio";

export default function UsersManageScreen({
  onOpenUserBook,
  onOpenWishRoute,
  onUserUpdated,
  onNavigateCreateUser,
  onNavigateHome,
  onNavigateEntry,
  hasActiveAdmin,
}) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingKey, setEditingKey] = useState(null);
  const [editAdmin, setEditAdmin] = useState("");
  const [editNormal, setEditNormal] = useState("");
  const [editName, setEditName] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [copiedWishKey, setCopiedWishKey] = useState("");

  const refreshUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await listUsers();
      setRecords(data.records || []);
    } catch (err) {
      setError(err?.message || "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUsers();
  }, [refreshUsers]);

  const startEdit = (rec) => {
    tapChime();
    setEditingKey(rec.bookKey);
    setEditAdmin(rec.adminUsername || "");
    setEditNormal(rec.normalUsername || rec.bookKey);
    setEditName(rec.name || "");
    setError("");
  };

  const handleSaveEdit = async (e, rec) => {
    e.preventDefault();
    const cleanAdmin = normalizeUsername(editAdmin);
    const cleanNormal = normalizeUsername(editNormal);

    if (!isValidUsername(cleanAdmin) || !isValidUsername(cleanNormal)) {
      setError("Admin and normal usernames cannot be empty.");
      return;
    }

    setBusyKey(rec.bookKey);
    setError("");
    try {
      const res = await updateUserAccount(rec.bookKey, {
        adminUsername: cleanAdmin,
        normalUsername: cleanNormal,
        name: editName,
      });
      if (res?.user) {
        onUserUpdated?.(res.user);
      }
      pop();
      setEditingKey(null);
      await refreshUsers();
    } catch (err) {
      setError(err?.message || "Failed to update user.");
    } finally {
      setBusyKey("");
    }
  };

  const handleWishRouteAction = async (rec, mode = "copy") => {
    tapChime();
    let sharePath = rec.wishShareId ? `/wishes/${rec.wishShareId}` : "";
    if (!sharePath) {
      setBusyKey(rec.bookKey);
      try {
        const res = await fetchWishPhotos(rec.bookKey);
        sharePath = res?.sharePath || "";
        if (res?.shareId) {
          setRecords((prev) =>
            prev.map((item) =>
              item.bookKey === rec.bookKey
                ? { ...item, wishShareId: res.shareId }
                : item
            )
          );
        }
      } catch (err) {
        setError(err?.message || "Could not get wish photo route.");
      } finally {
        setBusyKey("");
      }
    }
    if (!sharePath) return;

    if (mode === "open") {
      onOpenWishRoute?.(sharePath);
      return;
    }

    const fullUrl = `${window.location.origin}${sharePath}`;
    navigator.clipboard.writeText(fullUrl).then(() => {
      setCopiedWishKey(rec.bookKey);
      setTimeout(() => setCopiedWishKey(""), 2500);
    });
  };

  const handleDelete = async (rec) => {
    const confirmed = window.confirm(
      `Delete '@${rec.normalUsername}' (Admin: @${rec.adminUsername || "none"}) and all stored photos/audio?`
    );
    if (!confirmed) return;

    setBusyKey(rec.bookKey);
    setError("");
    try {
      await deleteUserAccount(rec.bookKey);
      pop();
      await refreshUsers();
    } catch (err) {
      setError(err?.message || "Failed to delete user.");
    } finally {
      setBusyKey("");
    }
  };

  return (
    <main className="auth-screen manage-users-screen" data-tone="dark">
      <div className="manage-card">
        <div className="manage-header">
          <div>
            <p className="auth-eyebrow">Admin Panel</p>
            <h1 className="auth-title">Manage Users</h1>
            <p className="auth-subtitle">
              Edit admin/normal usernames, display names, or delete user folders.
            </p>
          </div>
          <div className="manage-header-actions">
            {hasActiveAdmin && (
              <button
                type="button"
                className="manage-btn secondary"
                onClick={() => {
                  tapChime();
                  onNavigateHome();
                }}
              >
                ← Back to Book
              </button>
            )}
            <button
              type="button"
              className="manage-btn primary"
              onClick={() => {
                tapChime();
                onNavigateCreateUser();
              }}
            >
              + Create Users
            </button>
          </div>
        </div>

        {error && (
          <div className="auth-alert auth-alert-error" role="alert">
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="manage-empty">
            <span className="btn-loader-wrap">
              <span className="api-spinner" aria-hidden="true" />
              <span>Loading user folders...</span>
            </span>
          </div>
        ) : records.length === 0 ? (
          <p className="manage-empty">No users found yet. Create a user pair to get started.</p>
        ) : (
          <div className="manage-list">
            {records.map((rec) => {
              const isEditing = editingKey === rec.bookKey;
              const isBusy = busyKey === rec.bookKey;

              return (
                <div className="manage-item" key={rec.bookKey}>
                  {isEditing ? (
                    <form
                      className="manage-edit-form"
                      onSubmit={(e) => handleSaveEdit(e, rec)}
                    >
                      <div className="manage-edit-grid">
                        <label>
                          Admin Username
                          <input
                            type="text"
                            value={editAdmin}
                            onChange={(e) => setEditAdmin(e.target.value)}
                            disabled={isBusy}
                          />
                        </label>
                        <label>
                          Normal Username
                          <input
                            type="text"
                            value={editNormal}
                            onChange={(e) => setEditNormal(e.target.value)}
                            disabled={isBusy}
                          />
                        </label>
                        <label>
                          Recipient Name
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            disabled={isBusy}
                          />
                        </label>
                      </div>
                      <div className="manage-item-actions">
                        <button
                          type="submit"
                          className="manage-btn primary"
                          disabled={isBusy}
                        >
                          {isBusy ? "Saving..." : "Save"}
                        </button>
                        <button
                          type="button"
                          className="manage-btn secondary"
                          disabled={isBusy}
                          onClick={() => setEditingKey(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="manage-item-info">
                        <div className="manage-item-title">
                          <strong>{rec.name}</strong>
                          <span className="manage-folder-tag">
                            folder: {rec.bookKey}/
                          </span>
                        </div>
                        <div className="manage-item-meta">
                          <span>
                            Admin: <code>@{rec.adminUsername || "—"}</code>
                          </span>
                          <span>
                            Normal: <code>@{rec.normalUsername}</code>
                          </span>
                          <span>{rec.imageCount} photos</span>
                          <span>{rec.audioCount} audio</span>
                        </div>
                      </div>
                      <div className="manage-item-actions">
                        {rec.adminUsername && (
                          <button
                            type="button"
                            className="manage-btn secondary"
                            disabled={isBusy}
                            onClick={() => {
                              tapChime();
                              onOpenUserBook({
                                username: rec.adminUsername,
                                role: "admin",
                                bookKey: rec.bookKey,
                                adminUsername: rec.adminUsername,
                                normalUsername: rec.normalUsername,
                                name: rec.name,
                              });
                            }}
                          >
                            Open Book
                          </button>
                        )}
                        <button
                          type="button"
                          className="manage-btn secondary"
                          disabled={isBusy}
                          onClick={() => handleWishRouteAction(rec, "open")}
                        >
                          📸 Wishes
                        </button>
                        <button
                          type="button"
                          className="manage-btn secondary"
                          disabled={isBusy}
                          onClick={() => handleWishRouteAction(rec, "copy")}
                        >
                          {copiedWishKey === rec.bookKey ? "✓ Copied!" : "🔗 Share Wishes"}
                        </button>
                        <button
                          type="button"
                          className="manage-btn secondary"
                          disabled={isBusy}
                          onClick={() => startEdit(rec)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="manage-btn danger"
                          disabled={isBusy}
                          onClick={() => handleDelete(rec)}
                        >
                          {isBusy ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}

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
            onClick={refreshUsers}
          >
            ↻ Refresh List
          </button>
        </div>
      </div>
    </main>
  );
}
