# Birthday Book Image Storage Backend (Vercel-Ready)

A standalone Express backend for storing memory book images in **separate per-username folders**:
- **On Vercel (Production)**: Uses **Vercel Blob** (`@vercel/blob`) and organizes images into virtual folders `books/<username>/`.
- **Local Development**: Automatically falls back to `backend/uploads/<username>/` when `BLOB_READ_WRITE_TOKEN` is not set (or uses Vercel Blob if you set `BLOB_READ_WRITE_TOKEN` in `.env`).

---

## Folder Structure

```text
backend/
├── api/
│   └── index.js          # Vercel serverless function entrypoint
├── src/
│   ├── app.js            # Express app & REST endpoints
│   ├── server.js         # Local Node server runner
│   └── storage.js        # Per-username folder storage (Vercel Blob + local FS)
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
└── vercel.json           # Routes all traffic to /api/index.js
```

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Health check & active storage driver |
| `GET` | `/api/users` | List all usernames that have stored folders |
| `GET` | `/api/books/:username/images` | List all images stored for `:username` |
| `POST` | `/api/books/:username/images` | Upload image (`multipart/form-data`, field `image`, optional `index`, `caption`) |
| `PATCH` | `/api/books/:username/images/:index` | Update caption for image at page `index` |
| `DELETE` | `/api/books/:username/images/:index` | Delete image at page `index` |

Username rules: 2–40 characters (`a-z`, `0-9`, `-`, `_`).
Max upload size: 4 MB per image (`JPEG`, `PNG`, `WebP`, `GIF`, `AVIF`) — sized safely within Vercel's 4.5 MB serverless request limit.

---

## Local Development

```bash
cd backend
npm install
npm run dev
```

Server starts on `http://localhost:4000`. Images uploaded for user `ashok` are saved under `backend/uploads/ashok/`.

---

## Deploying to Vercel

### Option A: Deploy via Vercel Dashboard (Git)
1. Push this repository to GitHub/GitLab/Bitbucket.
2. Import the project in **Vercel Dashboard** and set **Root Directory** to `backend`.
3. In your Vercel project, go to **Storage → Create Database → Blob** and connect it to the project (this automatically sets `BLOB_READ_WRITE_TOKEN`).
4. (Optional) Set `ALLOWED_ORIGINS` to your frontend URL (e.g. `https://your-book-app.vercel.app`) or keep `*`.
5. Deploy!

### Option B: Deploy via Vercel CLI
```bash
cd backend
npm i -g vercel
vercel
# Connect Vercel Blob in Dashboard (Storage -> Blob), pull env or redeploy:
vercel --prod
```

---

## Connecting the Frontend

In the root `webapp/` folder, set `VITE_API_URL` in `.env` (or Vercel Frontend Environment Variables):

```env
VITE_API_URL=https://your-backend-project.vercel.app
```
