import app from "./app.js";
import { getStorageMode } from "./storage.js";

const PORT = Number.parseInt(process.env.PORT || "4000", 10);

app.listen(PORT, () => {
  console.log(
    `[birthday-book-backend] Listening on http://localhost:${PORT} (storage: ${getStorageMode()})`
  );
});
