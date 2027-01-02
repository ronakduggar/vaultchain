const express = require("express");
const path = require("path");

// Load admin-dashboard/.env when present (hosting platforms set real env vars instead)
try {
  process.loadEnvFile(path.join(__dirname, ".env"));
} catch {
  // no .env file
}

const app = express();
const PORT = Number(process.env.PORT || process.env.ADMIN_PORT) || 5001;
const BACKEND_URL = (process.env.BACKEND_API_URL || "http://localhost:5000").replace(/\/+$/, "");

app.disable("x-powered-by");

// Security headers
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

// Runtime client config (avoids hardcoding backend port in static HTML)
app.get("/config.js", (req, res) => {
  res.type("application/javascript");
  res.setHeader("Cache-Control", "no-store");
  res.send(`window.__VAULTCHAIN_CONFIG__ = ${JSON.stringify({ backendUrl: BACKEND_URL })};\n`);
});

// Serve static assets from public folder
app.use(express.static(path.join(__dirname, "public")));

// Fallback to index.html for SPA behavior
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`VaultChain Admin Console running at http://localhost:${PORT}`);
});
