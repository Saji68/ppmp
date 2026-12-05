# ============================================================================
#  سامانه ارزیابی عملکرد و تجربه همکاری
#  ایمیج تک‌مرحله‌ایِ ساده برای اجرای داخلی سازمان
# ============================================================================

FROM node:22-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# برای اجرای اسکریپت‌های دیتابیس داخل کانتینر
RUN apk add --no-cache libc6-compat

# --- وابستگی‌ها --------------------------------------------------------------
FROM base AS deps
COPY package.json package-lock.json* ./
RUN npm ci

# --- ساخت -------------------------------------------------------------------
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# در زمان build نیازی به اتصال واقعی به دیتابیس نیست
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"
ENV SESSION_SECRET="build-time-placeholder-secret-value-0123456789"
RUN npm run build

# --- اجرا -------------------------------------------------------------------
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000

RUN addgroup -g 1001 -S nodejs && adduser -u 1001 -S nextjs -G nodejs

COPY --from=deps    /app/node_modules ./node_modules
COPY --from=builder /app/.next        ./.next
COPY --from=builder /app/public       ./public
COPY --from=builder /app/drizzle      ./drizzle
COPY --from=builder /app/scripts      ./scripts
COPY --from=builder /app/src          ./src
COPY package.json tsconfig.json next.config.ts drizzle.config.ts ./

USER nextjs
EXPOSE 3000

# قبل از بالا آمدن اپ، migrationها اجرا می‌شوند تا دیتابیس همیشه به‌روز باشد
CMD ["sh", "-c", "node scripts/migrate.mjs && npm run start"]
