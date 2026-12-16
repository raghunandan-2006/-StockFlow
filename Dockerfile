FROM node:26.15.0-alpine3.24@sha256:5ad993aa6dbdfde1ee44f2e9d3cfba127e9985815965d4269b7ade77b54a8392 AS node-runtime

FROM node-runtime AS node-serving
# Service and operator entry points use Node directly.
RUN apk add --no-cache \
      busybox=1.37.0-r32 busybox-binsh=1.37.0-r32 ssl_client=1.37.0-r32 \
      libcrypto3=3.5.10-r0 libssl3=3.5.10-r0 zlib=1.4-r0 \
    && rm -rf /usr/local/lib/node_modules /opt/yarn-v* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg

FROM node-runtime AS node-base
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
# Keep the package manager independent of updates to the upstream image.
RUN --mount=type=cache,target=/root/.npm \
    npm install --global npm@12.0.1 --ignore-scripts --no-audit --no-fund \
    && test "$(npm --version)" = "12.0.1"

FROM node-base AS build-dependencies
RUN --mount=type=cache,target=/root/.npm \
    npm ci --engine-strict --strict-peer-deps --ignore-scripts --no-audit --no-fund

FROM build-dependencies AS backend-build
COPY backend/prisma.config.ts backend/tsconfig*.json backend/
COPY backend/prisma/schema.prisma backend/prisma/
COPY backend/src/ backend/src/
RUN npm run db:generate -w backend && npm run build -w backend

FROM build-dependencies AS frontend-build
COPY frontend/ frontend/
RUN npm run build -w frontend

FROM node-base AS runtime-dependencies
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace backend --omit=dev --omit=optional --omit=peer --engine-strict --strict-peer-deps --ignore-scripts --no-audit --no-fund \
    && test ! -d node_modules/prisma && test ! -d node_modules/vite

FROM node-serving AS api
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=runtime-dependencies /app/node_modules/ ./node_modules/
COPY --from=backend-build /app/node_modules/.prisma/ ./node_modules/.prisma/
COPY --from=backend-build /app/backend/package.json ./package.json
COPY --from=backend-build /app/backend/dist/ ./dist/
USER 1000:1000
EXPOSE 3000
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health/live',{signal:AbortSignal.timeout(2000)}).then(r=>{if(!r.ok)process.exitCode=1}).catch(()=>{process.exitCode=1})"]
ENTRYPOINT ["node", "dist/server.js"]

FROM node-base AS migration-dependencies
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace backend --engine-strict --strict-peer-deps --ignore-scripts --no-audit --no-fund
WORKDIR /app/backend
RUN CHECKPOINT_DISABLE=1 node ../node_modules/prisma/build/index.js --version \
    && find ../node_modules/@prisma/engines -name "schema-engine-linux-musl*-openssl-3.0.x" -type f | grep -q .

FROM node-serving AS migration
ENV NODE_ENV=production
WORKDIR /app/backend
COPY --from=migration-dependencies /app/node_modules/ /app/node_modules/
COPY backend/prisma.config.ts ./
COPY backend/prisma/ ./prisma/
COPY infrastructure/migrate.mjs backend/src/secrets.ts ./
USER 1000:1000
ENTRYPOINT ["node", "migrate.mjs"]
CMD ["deploy"]

FROM node:26.15.0-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS worker-node
RUN dpkg-query -s libatomic1 > /atomic.status

FROM python:3.14-slim-trixie@sha256:03d49e06b761277805c529646a538515c22d7b1e2240fc62b704b0e027a2ae2e AS worker-python
COPY ml/requirements-linux.lock /build/
RUN python -m pip install --no-cache-dir --only-binary=:all: --require-hashes --target=/packages -r /build/requirements-linux.lock \
    && PYTHONPATH=/packages python -m pip check

FROM runtime-dependencies AS worker-pg
RUN mkdir /driver && cp -r node_modules/pg* node_modules/postgres-* node_modules/split2 node_modules/xtend /driver/

FROM python:3.14-slim-trixie@sha256:03d49e06b761277805c529646a538515c22d7b1e2240fc62b704b0e027a2ae2e AS worker-libs
# F17. Package only the interpreter, its required native libraries and their
# complete dpkg records. No shell, pip, database clients or system management tools.
COPY --from=worker-node /atomic.status /rootfs/var/lib/dpkg/status
COPY --from=worker-node /usr/share/doc/libatomic1/ /rootfs/usr/share/doc/libatomic1/
COPY --from=worker-node /usr/lib/x86_64-linux-gnu/libatomic.so.1* /rootfs/usr/lib/x86_64-linux-gnu/
RUN set -eu; \
    mkdir -p /rootfs/etc /rootfs/usr/local/bin /rootfs/usr/local/lib /rootfs/tmp; \
    chmod 1777 /rootfs/tmp; \
    cp -L /etc/os-release /etc/debian_version /rootfs/etc/; \
    for pkg in libc6 libbz2-1.0 libffi8 libgcc-s1 liblzma5 libssl3t64 libstdc++6 libzstd1 zlib1g; do \
      echo >> /rootfs/var/lib/dpkg/status; dpkg-query -s "$pkg" >> /rootfs/var/lib/dpkg/status; \
      dpkg-query -L "$pkg" | while read -r f; do \
        if [ -f "$f" ] || [ -L "$f" ]; then cp -a --parents "$f" /rootfs; fi; \
      done; \
    done; \
    ln -s usr/lib /rootfs/lib; ln -s usr/lib64 /rootfs/lib64; \
    cp /usr/local/bin/python3 /rootfs/usr/local/bin/; \
    cp -a /usr/local/lib/libpython3.14.so* /rootfs/usr/local/lib/; \
    cd /usr/local/lib; \
    tar --exclude=site-packages --exclude=ensurepip --exclude='_uuid.*.so' --exclude='_sqlite3.*.so' \
      --exclude='_curses*.so' --exclude='readline.*.so' --exclude='_tkinter.*.so' \
      --exclude='_*dbm.*.so' -cf /stdlib.tar python3.14; \
    tar -C /rootfs/usr/local/lib -xf /stdlib.tar

FROM scratch AS worker
COPY --from=worker-libs /rootfs/ /
ENV LD_LIBRARY_PATH=/usr/local/lib
WORKDIR /app
COPY --from=worker-node /usr/local/bin/node /usr/local/bin/
COPY --from=worker-python /packages/ /usr/local/lib/python3.14/site-packages/
COPY --from=worker-pg /driver/ node_modules/
COPY ml/stockflow_ml/ ml/stockflow_ml/
COPY backend/worker/ backend/worker/
USER 10002:10002
RUN ["/usr/local/bin/node", "--input-type=module", "-e", "import 'pg'"]
RUN ["/usr/local/bin/python3", "-B", "-c", "import ml.stockflow_ml.batch"]
STOPSIGNAL SIGTERM
ENTRYPOINT ["/usr/local/bin/node", "backend/worker/main.mjs"]

FROM golang:1.27.5-alpine@sha256:116c17d8c68fa18fe4d06e6701246279c4640780f2b45d91282fa33b3bc8e3b1 AS caddy-binary
ENV CGO_ENABLED=0 GOTOOLCHAIN=local GOPROXY=https://proxy.golang.org
WORKDIR /src
RUN --mount=type=bind,source=infrastructure/caddy,target=/src \
    --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    go mod download && go mod verify \
    && go build -mod=readonly -trimpath -buildvcs=false -ldflags="-s -w" -o /out/caddy .

FROM alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf AS edge
ENV XDG_CONFIG_HOME=/config XDG_DATA_HOME=/data
# Apply the signed Alpine security revisions absent from the pinned base.
RUN apk add --no-cache \
    busybox=1.37.0-r32 busybox-binsh=1.37.0-r32 ssl_client=1.37.0-r32 \
    libcrypto3=3.5.10-r0 libssl3=3.5.10-r0 zlib=1.4-r0
COPY --from=caddy-binary /out/caddy /usr/bin/caddy
COPY infrastructure/Caddyfile /etc/caddy/Caddyfile
COPY --from=frontend-build /app/frontend/dist/ /srv/
USER 10001:10001
EXPOSE 8080 8443
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8081/health/live"]
ENTRYPOINT ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
