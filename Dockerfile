FROM node:20-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# The viewer reads VITE_API_BASE_URL at build time (see src/services/*CloudApi.ts and worldApi.ts).
# Default is empty, which makes the app fall back to same-origin /api requests.
# A localhost default used to be baked into images by accident, so it is now
# rejected outright instead of silently shipping a dev address.
ARG VITE_API_BASE_URL=""
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN if echo "$VITE_API_BASE_URL" | grep -qiE 'localhost|127\.0\.0\.1'; then \
      echo "ERROR: refusing to bake a localhost API base into the image."; \
      echo "Pass --build-arg VITE_API_BASE_URL=https://api.example.com, or leave it empty for same-origin."; \
      exit 1; \
    fi
RUN pnpm build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runner
COPY deploy/server/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]