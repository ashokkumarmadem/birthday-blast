import mongoose from "mongoose";

export const MEDIA_CATEGORIES = [
  "book_image",
  "book_audio",
  "arrow_image",
  "arrow_audio",
  "hearts_image",
  "hearts_audio",
  "gallery_image",
  "gallery_audio",
  "special_note_audio",
  "book_video",
  "wish_photo",
];

const BookSchema = new mongoose.Schema(
  {
    bookKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    adminUsername: {
      type: String,
      default: "",
      trim: true,
      lowercase: true,
      index: true,
    },
    normalUsername: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    name: {
      type: String,
      default: "",
      trim: true,
    },
    wishShareId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      lowercase: true,
    },
    bookPageCount: {
      type: Number,
      default: null,
    },
    bookShowText: {
      type: Boolean,
      default: true,
    },
    bookIsLove: {
      type: Boolean,
      default: false,
    },
    captions: {
      type: Map,
      of: String,
      default: () => ({}),
    },
    heartsCaptions: {
      type: Map,
      of: String,
      default: () => ({}),
    },
    galleryCaptions: {
      type: Map,
      of: String,
      default: () => ({}),
    },
    personalize: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: "books",
  }
);

const MediaAssetSchema = new mongoose.Schema(
  {
    bookKey: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    category: {
      type: String,
      required: true,
      enum: MEDIA_CATEGORIES,
      index: true,
    },
    index: {
      type: Number,
      default: 0,
    },
    filename: {
      type: String,
      required: true,
      trim: true,
    },
    photoId: {
      type: String,
      default: null,
    },
    title: {
      type: String,
      default: "",
      trim: true,
    },
    caption: {
      type: String,
      default: "",
      trim: true,
    },
    contentType: {
      type: String,
      default: "",
    },
    format: {
      type: String,
      default: "",
    },
    size: {
      type: Number,
      default: 0,
    },
    secure_url: {
      type: String,
      required: true,
      trim: true,
    },
    public_id: {
      type: String,
      required: true,
      trim: true,
    },
    resource_type: {
      type: String,
      required: true,
      enum: ["image", "video", "raw"],
    },
    timestamp: {
      type: Number,
      default: () => Date.now(),
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    collection: "media_assets",
  }
);

MediaAssetSchema.index({ bookKey: 1, category: 1, index: 1 });
MediaAssetSchema.index({ bookKey: 1, category: 1, filename: 1 });

export const Book = mongoose.models.Book || mongoose.model("Book", BookSchema);
export const MediaAsset =
  mongoose.models.MediaAsset || mongoose.model("MediaAsset", MediaAssetSchema);
