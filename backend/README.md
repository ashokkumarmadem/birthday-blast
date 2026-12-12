# Birthday Book Media & Metadata Backend (Vercel-Ready)

A standalone Express backend for storing memory book media and metadata per user:
- **Media Storage**: **Cloudinary** (`cloudinary`) with `resource_type: "auto"` for images, audio, and video, organized under `${CLOUDINARY_FOLDER || "birthday-blast"}/books/<bookKey>/`.
- **Metadata Storage**: **MongoDB Atlas** (`mongoose`) using a serverless-safe cached connection.
- **Large Audio & Video Uploads**: Uses signed direct client-side Cloudinary uploads (`/api/books/:username/upload-signature`) to bypass Vercel's 4.5 MB serverless body size limit.

---

## Folder Structure

```text
backend/
├── api/
│   └── index.js              # Vercel serverless function entrypoint
├── src/
│   ├── lib/
│   │   ├── cloudinary.js     # Cloudinary configuration, signed uploads & asset deletion
│   │   └── mongodb.js        # Serverless-safe cached Mongoose connection helper
│   ├── app.js                # Express app & REST endpoints
│   ├── models.js             # Mongoose schemas (Book, MediaAsset)
│   ├── server.js             # Local Node server runner
│   └── storage.js            # Business logic for books, media assets & wish shares
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
└── vercel.json               # Routes all traffic to /api/index.js
```

---

## Environment Variables

```env
PORT=4000
ALLOWED_ORIGINS=*
MONGODB_URI=
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
CLOUDINARY_FOLDER=birthday-blast
```

---

## Local Development

```bash
cd backend
npm install
npm run dev
```

Server starts on `http://localhost:4000`.
