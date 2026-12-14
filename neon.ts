import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Declare your Neon services here
  preview: {
    realtime: true,
  },
  auth: true,
  aiGateway: true,
  functions: {
    api: {
      name: "Inferno API",
      source: "./hello.ts",
      env: {
        SMTP_HOST: { value: process.env.SMTP_HOST || "smtp.gmail.com", required: true },
        SMTP_PORT: { value: process.env.SMTP_PORT || "465", required: true },
        SMTP_USER: { value: process.env.SMTP_USER, required: true },
        SMTP_APP_PASSWORD: { value: process.env.SMTP_APP_PASSWORD, required: true },
        SMTP_FROM: { value: process.env.SMTP_FROM, required: true },
        SMTP_TO: { value: process.env.SMTP_TO, required: true },
        RAZORPAY_KEY_ID: { value: process.env.RAZORPAY_KEY_ID, required: true },
        RAZORPAY_KEY_SECRET: { value: process.env.RAZORPAY_KEY_SECRET, required: true },
        RAZORPAY_WEBHOOK_SECRET: { value: process.env.RAZORPAY_WEBHOOK_SECRET, required: true },
        ADMIN_LOGIN_ID: { value: process.env.ADMIN_LOGIN_ID, required: true },
        ADMIN_PASSWORD: { value: process.env.ADMIN_PASSWORD, required: true },
        ADMIN_TOKEN_SECRET: { value: process.env.ADMIN_TOKEN_SECRET, required: true },
      },
    },
  },
  buckets: {
    // "private" is the default; use "public_read" for anonymous reads
    uploads: { access: "private" },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
});
