# Single image serving both the API and the built frontend from one web
# service (see backend/src/app.ts), deployed on Render — build context must
# be the repo root since this needs both backend/ and frontend/.
#
#   docker build -t ldfm .
#
# Build-time frontend config (baked into the static build, not read at
# runtime) is passed via --build-arg:
#   docker build -t ldfm --build-arg VITE_GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com .

FROM node:20-slim AS frontend-build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ARG VITE_GOOGLE_CLIENT_ID
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID
RUN npm run build

FROM node:20-slim AS backend-build
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
RUN npx prisma generate
RUN npm run build

FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=backend-build /app/backend/package*.json ./
RUN npm ci --omit=dev
COPY --from=backend-build /app/backend/dist ./dist
COPY --from=backend-build /app/backend/prisma ./prisma
COPY --from=backend-build /app/backend/node_modules/.prisma ./node_modules/.prisma
COPY --from=frontend-build /app/frontend/dist ./frontend/dist

EXPOSE 8080
# db push (not migrate) because there's no reachable database to generate
# tracked migration files against in the dev environment this was built in —
# see docs/12-deployment.md. Safe to run on every boot: it's a no-op once the
# schema already matches, which matters since Render restarts the container
# on every deploy and (on the free tier) after idle spin-down.
CMD ["npm", "run", "start:prod"]
