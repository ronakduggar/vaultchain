import nodemailer from "nodemailer";

const getTransporter = () => {
  if (!process.env.SMTP_HOST) return null;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
      : undefined,
  });
};

const buildResetUrl = (email, token, role) => {
  const baseUrl = process.env.PASSWORD_RESET_URL;
  if (!baseUrl) return null;
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.searchParams.set("token", token);
    url.searchParams.set("email", email);
    url.searchParams.set("role", role);
    return url.toString();
  } catch {
    return null;
  }
};

export const sendPasswordResetEmail = async (email, token, role) => {
  const transporter = getTransporter();
  if (!transporter) {
    console.warn("SMTP not configured - reset email not sent");
    return false;
  }
  const resetUrl = buildResetUrl(email, token, role);
  if (!resetUrl) {
    console.warn("PASSWORD_RESET_URL is missing or invalid - reset email not sent");
    return false;
  }
  try {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: email,
      subject: "VaultChain password reset",
      text: `Reset your VaultChain password using this link: ${resetUrl}. This link expires in 15 minutes.`,
    });
    return true;
  } catch (error) {
    console.error("Failed to send reset email:", error.message);
    return false;
  }
};
