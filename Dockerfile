# syntax=docker/dockerfile:1
FROM denoland/deno:2.9.8 AS build-stage

WORKDIR /app

COPY deno.json .npmrc ./
COPY tsconfig.json vite.config.ts index.html ./
COPY public/ ./public/
COPY src/ ./src/

RUN --mount=type=secret,id=github_token \
    sh -ec ' \
        trap "rm -f \"$HOME/.npmrc\"" EXIT; \
        TOKEN="$(tr -d "\r\n" < /run/secrets/github_token 2>/dev/null || true)"; \
        if [ -z "$TOKEN" ]; then \
            echo "ERROR: Secret BuildKit github_token vide. Définissez GITHUB_TOKEN (scope read:packages) dans .env ou votre shell." >&2; \
            exit 1; \
        fi; \
        printf "@lotso-trading:registry=https://npm.pkg.github.com/\n//npm.pkg.github.com/:_authToken=%s\n" "$TOKEN" > "$HOME/.npmrc"; \
        deno install --min-dep-age=0 --node-modules-dir; \
        deno task build \
    '

FROM nginxinc/nginx-unprivileged:alpine AS production-stage

COPY --chown=101:101 nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build-stage --chown=101:101 /app/dist /usr/share/nginx/html

EXPOSE 8080

USER root
RUN apk upgrade --no-cache
USER 101:101

CMD ["nginx", "-g", "daemon off;"]
