import crypto from "crypto";
import User from "../models/User.js";
import Admin from "../models/Admin.js";
import SecurityLog from "../models/SecurityLog.js";
import { revokeToken } from "../config/redis.js";
import { sendPasswordResetEmail } from "../config/mailer.js";
import { extractBearer, verifyTokenPayload } from "../middleware/auth.js";
import {
  hashPassword,
  comparePassword,
  issueToken,
  generateResetToken,
  compareTokenHash,
  safeTimingEqualStrings,
  normalizeEmail,
  deriveFakeSalt,
  isValidHex64,
  isValidSalt,
  getClientMeta,
  publicUser,
} from "../services/authService.js";

const RESET_TTL = 15 * 60 * 1000; // 15 minutes
const MIN_PASSWORD_LEN = 8;
const MAX_PASSWORD_LEN = 128;

const emitAdminAlert = (req, payload) => {
  try {
    req.app?.get("io")?.to("admins").emit("admin_alert", payload);
  } catch {
    // Non-fatal real-time notification failure
  }
};

const handleForgotPassword = (Model, action, role) => async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const account = await Model.findOne({ email }).select(
      "+passwordResetTokenHash +passwordResetExpiresAt"
    );

    const allowDevToken =
      process.env.NODE_ENV === "development" && process.env.ALLOW_DEV_RESET_TOKEN === "true";

    if (account) {
      const rawToken = generateResetToken();
      account.passwordResetTokenHash = crypto
        .createHash("sha256")
        .update(rawToken)
        .digest("hex");
      account.passwordResetExpiresAt = new Date(Date.now() + RESET_TTL);
      await account.save();

      await SecurityLog.create({
        email,
        action,
        status: "SUCCESS",
        details: "Reset token generated",
        ...getClientMeta(req),
      });

      if (allowDevToken) {
        const emailSent = await sendPasswordResetEmail(email, rawToken, role);
        if (!emailSent) {
          return res.json({
            message: "If an account exists, reset instructions have been sent",
            resetToken: rawToken,
          });
        }
      } else {
        void sendPasswordResetEmail(email, rawToken, role).catch((err) => {
          console.error("Background reset email failed:", err.message);
        });
      }
    }

    return res.json({
      message: "If an account exists, reset instructions have been sent",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Server error" });
  }
};

const handleResetPassword = (Model, action, isAdmin) => async (req, res) => {
  try {
    const { email, token, password, loginHash, salt } = req.body || {};
    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail || typeof token !== "string" || !token) {
      return res.status(400).json({ message: "Email and reset token are required" });
    }

    const hasPassword = password !== undefined && password !== "";
    const hasLoginHash = loginHash !== undefined && loginHash !== "";

    if (hasPassword === hasLoginHash) {
      return res.status(400).json({
        message: "Provide either a password or zero-knowledge (loginHash and salt)",
      });
    }

    if (hasPassword) {
      if (typeof password !== "string" || password.length < MIN_PASSWORD_LEN || password.length > MAX_PASSWORD_LEN) {
        return res.status(400).json({
          message: `Password must be between ${MIN_PASSWORD_LEN} and ${MAX_PASSWORD_LEN} characters`,
        });
      }
    } else {
      if (isAdmin) {
        return res.status(400).json({ message: "Admin reset requires a password" });
      }
      if (!isValidHex64(loginHash) || !isValidSalt(salt)) {
        return res.status(400).json({
          message: "loginHash must be a 64-character hex digest and salt must be 16-128 characters",
        });
      }
    }

    const account = await Model.findOne({ email: normalizedEmail }).select(
      "+passwordResetTokenHash +passwordResetExpiresAt +loginHash"
    );
    if (!account) {
      return res.status(400).json({ message: "Reset token is invalid or expired" });
    }

    const isValid = compareTokenHash(token, account.passwordResetTokenHash);
    const isExpired =
      !account.passwordResetExpiresAt || account.passwordResetExpiresAt < new Date();

    if (!isValid || isExpired) {
      return res.status(400).json({ message: "Reset token is invalid or expired" });
    }

    if (hasPassword) {
      account.passwordHash = await hashPassword(password);
    } else {
      account.passwordHash = await hashPassword(loginHash);
      account.salt = salt;
    }

    if (!isAdmin) {
      account.loginHash = "";
    }
    account.tokenVersion = (account.tokenVersion ?? 0) + 1;
    account.passwordResetTokenHash = null;
    account.passwordResetExpiresAt = null;
    await account.save();

    await SecurityLog.create({
      email: account.email,
      action,
      status: "SUCCESS",
      details: "Password reset successful",
      ...getClientMeta(req),
    });

    return res.json({ message: "Password reset successful" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Server error" });
  }
};

export const getSalt = async (req, res) => {
  try {
    const normalizedEmail = normalizeEmail(req.query?.email);
    if (!normalizedEmail) {
      return res.status(400).json({ message: "Email parameter is required" });
    }

    const user = await User.findOne({ email: normalizedEmail }).select("salt");
    const salt = user?.salt || deriveFakeSalt(normalizedEmail);
    return res.json({ salt });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Server error" });
  }
};

export const registerUser = async (req, res) => {
  try {
    const { name, email, password, loginHash, salt } = req.body || {};
    const normalizedEmail = normalizeEmail(email);

    if (typeof name !== "string" || !name.trim() || name.trim().length > 100 || !normalizedEmail) {
      return res.status(400).json({ message: "Valid name and email are required" });
    }

    const hasPassword = password !== undefined && password !== "";
    const hasLoginHash = loginHash !== undefined && loginHash !== "";

    if (hasPassword === hasLoginHash) {
      return res.status(400).json({
        message: "Provide either password or (loginHash and salt)",
      });
    }

    let passwordHash = "";
    let storedSalt = "";

    if (hasPassword) {
      if (
        typeof password !== "string" ||
        password.length < MIN_PASSWORD_LEN ||
        password.length > MAX_PASSWORD_LEN
      ) {
        return res.status(400).json({
          message: `Password must be between ${MIN_PASSWORD_LEN} and ${MAX_PASSWORD_LEN} characters`,
        });
      }
      passwordHash = await hashPassword(password);
    } else {
      if (!isValidHex64(loginHash) || !isValidSalt(salt)) {
        return res.status(400).json({
          message: "loginHash must be a 64-character hex digest and salt must be 16-128 characters",
        });
      }
      // Never store plaintext loginHash - always bcrypt-hash it
      passwordHash = await hashPassword(loginHash);
      storedSalt = salt;
    }

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ message: "An account already exists with this email" });
    }

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      loginHash: "",
      salt: storedSalt,
    });

    await SecurityLog.create({
      userId: user._id,
      email: user.email,
      action: "USER_REGISTER",
      status: "SUCCESS",
      details: storedSalt ? "User registered with zero-knowledge salt" : "User registered",
      ...getClientMeta(req),
    });

    emitAdminAlert(req, { type: "USER_REGISTER", email: user.email });

    const token = issueToken(user, "user");
    return res.status(201).json({ token, user: publicUser(user) });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: "An account already exists with this email" });
    }
    console.error(error);
    return res.status(500).json({ message: "Server error" });
  }
};

export const loginUser = async (req, res) => {
  try {
    const { email, password, loginHash } = req.body || {};
    const normalizedEmail = normalizeEmail(email);

    const hasPassword = typeof password === "string" && password.length > 0;
    const hasLoginHash = typeof loginHash === "string" && loginHash.length > 0;

    if (!normalizedEmail || (!hasPassword && !hasLoginHash) || (hasPassword && hasLoginHash)) {
      return res.status(400).json({ message: "Email and password or loginHash are required" });
    }

    const user = await User.findOne({ email: normalizedEmail }).select(
      "+passwordHash +loginHash +pinHash"
    );
    if (!user || !user.isActive) {
      await SecurityLog.create({
        email: normalizedEmail,
        action: "USER_LOGIN",
        status: "FAILED",
        details: "User not found or inactive",
        ...getClientMeta(req),
      });
      return res.status(401).json({ message: "Invalid email or password" });
    }

    let isMatch = false;
    if (hasLoginHash) {
      if (user.passwordHash) {
        isMatch = await comparePassword(loginHash, user.passwordHash);
      } else if (user.loginHash) {
        // Legacy plaintext loginHash migration: timing-safe compare, then migrate to bcrypt
        isMatch = safeTimingEqualStrings(user.loginHash, loginHash);
        if (isMatch) {
          user.passwordHash = await hashPassword(loginHash);
          user.loginHash = "";
          await user.save();
        }
      }
    } else if (hasPassword && user.passwordHash) {
      isMatch = await comparePassword(password, user.passwordHash);
    }

    if (!isMatch) {
      await SecurityLog.create({
        email: normalizedEmail,
        action: "USER_LOGIN",
        status: "FAILED",
        details: "Incorrect credentials",
        ...getClientMeta(req),
      });
      return res.status(401).json({ message: "Invalid email or password" });
    }

    await SecurityLog.create({
      userId: user._id,
      email: user.email,
      action: "USER_LOGIN",
      status: "SUCCESS",
      details: "User logged in successfully",
      ...getClientMeta(req),
    });

    const token = issueToken(user, "user");
    return res.json({ token, user: publicUser(user) });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Server error" });
  }
};

export const setupPin = async (req, res) => {
  try {
    const { pinHash } = req.body || {};
    if (!isValidHex64(pinHash)) {
      return res.status(400).json({ message: "pinHash must be a 64-character hex digest" });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    user.pinHash = await hashPassword(pinHash);
    await user.save();

    await SecurityLog.create({
      userId: user._id,
      email: user.email,
      action: "PIN_SETUP",
      status: "SUCCESS",
      details: "PIN successfully updated",
      ...getClientMeta(req),
    });

    return res.json({ message: "PIN setup successful", hasPin: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Server error" });
  }
};

export const verifyPin = async (req, res) => {
  try {
    const { pinHash } = req.body || {};
    if (!isValidHex64(pinHash)) {
      return res.status(400).json({ message: "pinHash must be a 64-character hex digest" });
    }

    const user = await User.findById(req.user.id).select("+pinHash");
    if (!user || !user.pinHash) {
      return res.status(400).json({ message: "PIN has not been configured" });
    }

    const isMatch = await comparePassword(pinHash, user.pinHash);
    await SecurityLog.create({
      userId: user._id,
      email: user.email,
      action: "PIN_VERIFY",
      status: isMatch ? "SUCCESS" : "FAILED",
      details: isMatch ? "PIN verified" : "Invalid PIN attempt",
      ...getClientMeta(req),
    });

    if (!isMatch) {
      return res.status(401).json({ message: "Invalid PIN" });
    }
    return res.json({ valid: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Server error" });
  }
};

export const setupBiometric = async (req, res) => {
  try {
    const { enabled } = req.body || {};
    if (typeof enabled !== "boolean") {
      return res.status(400).json({ message: "enabled must be a boolean" });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    user.isBiometricEnabled = enabled;
    await user.save();

    await SecurityLog.create({
      userId: user._id,
      email: user.email,
      action: "BIOMETRIC_TOGGLE",
      status: "SUCCESS",
      details: `Biometrics setup toggled to ${enabled}`,
      ...getClientMeta(req),
    });

    return res.json({
      message: "Biometrics preference updated",
      enabled: user.isBiometricEnabled,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Server error" });
  }
};

export const registerAdmin = async (req, res) => {
  try {
    const adminCount = await Admin.countDocuments();
    if (adminCount > 0) {
      try {
        await verifyTokenPayload(extractBearer(req), "admin");
      } catch (authError) {
        return res.status(authError.status || 401).json({ message: authError.message });
      }
    } else {
      const configuredSecret = process.env.ADMIN_BOOTSTRAP_SECRET;
      const providedSecret = req.get("x-admin-bootstrap-secret");
      if (
        !configuredSecret ||
        !providedSecret ||
        !safeTimingEqualStrings(configuredSecret, providedSecret)
      ) {
        return res.status(403).json({
          message: "Admin registration is disabled. Provide a valid bootstrap secret for initial setup.",
        });
      }
    }

    const { name, email, password } = req.body || {};
    const normalizedEmail = normalizeEmail(email);

    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.trim().length > 100 ||
      !normalizedEmail ||
      typeof password !== "string" ||
      password.length < MIN_PASSWORD_LEN ||
      password.length > MAX_PASSWORD_LEN
    ) {
      return res.status(400).json({
        message: `Name, email, and a password between ${MIN_PASSWORD_LEN} and ${MAX_PASSWORD_LEN} characters are required`,
      });
    }

    const existing = await Admin.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ message: "Admin already exists" });
    }

    const passwordHash = await hashPassword(password);
    const admin = await Admin.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
    });

    await SecurityLog.create({
      email: admin.email,
      action: "ADMIN_REGISTER",
      status: "SUCCESS",
      ...getClientMeta(req),
    });

    const token = issueToken(admin, "admin");
    return res.status(201).json({
      token,
      admin: { id: admin._id, name: admin.name, email: admin.email },
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: "Admin already exists" });
    }
    console.error(error);
    return res.status(500).json({ message: "Server error" });
  }
};

export const loginAdmin = async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail || typeof password !== "string" || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const admin = await Admin.findOne({ email: normalizedEmail }).select("+passwordHash");
    if (!admin || !admin.isActive) {
      await SecurityLog.create({
        email: normalizedEmail,
        action: "ADMIN_LOGIN",
        status: "FAILED",
        details: "Admin not found or inactive",
        ...getClientMeta(req),
      });
      return res.status(401).json({ message: "Invalid email or password" });
    }

    const isMatch = await comparePassword(password, admin.passwordHash);
    if (!isMatch) {
      await SecurityLog.create({
        email: normalizedEmail,
        action: "ADMIN_LOGIN",
        status: "FAILED",
        details: "Incorrect password",
        ...getClientMeta(req),
      });
      return res.status(401).json({ message: "Invalid email or password" });
    }

    await SecurityLog.create({
      email: admin.email,
      action: "ADMIN_LOGIN",
      status: "SUCCESS",
      ...getClientMeta(req),
    });

    const token = issueToken(admin, "admin");
    return res.json({
      token,
      admin: { id: admin._id, name: admin.name, email: admin.email },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Server error" });
  }
};

export const forgotPasswordUser = handleForgotPassword(
  User,
  "USER_PASSWORD_RESET_REQUEST",
  "user"
);

export const forgotPasswordAdmin = handleForgotPassword(
  Admin,
  "ADMIN_PASSWORD_RESET_REQUEST",
  "admin"
);

export const resetPasswordUser = handleResetPassword(
  User,
  "USER_PASSWORD_RESET",
  false
);

export const resetPasswordAdmin = handleResetPassword(
  Admin,
  "ADMIN_PASSWORD_RESET",
  true
);

export const logout = async (req, res) => {
  try {
    const { jti, exp, email, role } = req.user;
    await revokeToken(jti, exp);
    await SecurityLog.create({
      email,
      action: role === "admin" ? "ADMIN_LOGOUT" : "USER_LOGOUT",
      status: "SUCCESS",
      ...getClientMeta(req),
    });
    return res.json({ message: "Logged out successfully" });
  } catch (error) {
    console.error(error);
    return res.status(503).json({ message: "Logout service unavailable" });
  }
};
