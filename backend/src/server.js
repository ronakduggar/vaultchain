import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import cors from "cors";
import mongoose from "mongoose";
import { Server as SocketServer } from "socket.io";
import connectDB from "./config/db.js";
import { connectRedis, redisClient } from "./config/redis.js";
import { verifySocketToken } from "./middleware/auth.js";
import { createRateLimiter } from "./middleware/rateLimit.js";

import authRouter from "./routes/auth.js";
import transactionRouter from "./routes/transaction.js";
import userRouter from "./routes/user.js";
import adminRouter from "./routes/admin.js";
import vaultRouter from "./routes/vault.js";

const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5001",
  "http://127.0.0.1:5001",
  "http://localhost:8081",
  "http://localhost:19006",
];

const getAllowedOrigins = () => {
  const configured = process.env.CORS_ORIGIN;
  if (!configured) return DEFAULT_ALLOWED_ORIGINS;
  return configured
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
};

const corsOriginCheck = (origin, callback) => {
  if (!origin) return callback(null, true); // non-browser / same-origin clients
  if (getAllowedOrigins().includes(origin)) return callback(null, true);
  return callback(null, false);
};

export const createApp = () => {
  const app = express();
  const server = http.createServer(app);

  const io = new SocketServer(server, {
    cors: {
      origin: corsOriginCheck,
      credentials: true,
    },
  });

  app.set("io", io);
  app.disable("x-powered-by");
  // Behind a hosting proxy (Render, Railway, nginx) set TRUST_PROXY=1 so rate limits use the real client IP
  if (process.env.TRUST_PROXY) {
    app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);
  }

  // Security headers
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-site");
    next();
  });

  app.use(
    cors({
      origin: corsOriginCheck,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "100kb" }));

  // General API rate limit
  app.use(
    "/api",
    createRateLimiter({
      windowMs: 60 * 1000,
      max: 120,
      keyPrefix: "api",
    })
  );

  // Routes
  app.use("/api/auth", authRouter);
  app.use("/api/transactions", transactionRouter);
  app.use("/api/users", userRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/vault", vaultRouter);

  // Basic health check
  app.get("/health", (req, res) => {
    res.json({ status: "healthy", timestamp: new Date() });
  });

  // Authenticated Socket.io handshake
  io.use(async (socket, next) => {
    try {
      const authHeader = socket.handshake.headers?.authorization;
      const bearer =
        typeof authHeader === "string" && authHeader.startsWith("Bearer ")
          ? authHeader.slice(7).trim()
          : null;
      const token = socket.handshake.auth?.token || bearer;
      socket.user = await verifySocketToken(token);
      return next();
    } catch {
      return next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    if (socket.user?.role === "admin") {
      socket.join("admins");
    }
    socket.on("disconnect", () => {
      // cleaned up automatically by Socket.io
    });
  });

  // 404 handler
  app.use((req, res) => {
    res.status(404).json({ message: "Route not found" });
  });

  // Global error handler
  app.use((err, req, res, _next) => {
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
      return res.status(400).json({ message: "Invalid JSON payload" });
    }
    console.error("Unhandled server error:", err.message);
    return res.status(err.status || 500).json({ message: "Server error" });
  });

  return { app, server, io };
};

const isMainModule = () => {
  if (!process.argv[1]) return false;
  return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
};

if (isMainModule()) {
  if (!process.env.JWT_SECRET) {
    console.error("FATAL: JWT_SECRET is not defined in environment");
    process.exit(1);
  }

  const { server, io } = createApp();
  const PORT = Number(process.env.PORT) || 5000;

  Promise.all([connectDB(), connectRedis()])
    .then(() => {
      server.listen(PORT, () => {
        console.log(`Server is running on port ${PORT}`);
      });

      const shutdown = async () => {
        io.close();
        server.close(async () => {
          try {
            await mongoose.connection.close();
            if (redisClient.isOpen) await redisClient.quit();
          } finally {
            process.exit(0);
          }
        });
      };

      process.on("SIGTERM", shutdown);
      process.on("SIGINT", shutdown);
    })
    .catch((err) => {
      console.error("Failed to start server:", err);
      process.exit(1);
    });
}
