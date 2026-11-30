# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS web
WORKDIR /source
COPY src/Web/package*.json ./
RUN npm ci
COPY src/Web/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0-noble AS build
WORKDIR /source
COPY . .
RUN dotnet publish src/Portal -c Release -o /publish/portal \
 && dotnet publish src/Worker -c Release -o /publish/worker \
 && dotnet publish src/Runner -c Release -o /publish/runner

FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble AS portal
WORKDIR /app
COPY --from=build /publish/portal/ ./
COPY --from=web /source/dist/ ./wwwroot/
USER $APP_UID
ENTRYPOINT ["dotnet", "Nuplane.Portal.dll"]

FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble AS worker
RUN apt-get update && apt-get install -y --no-install-recommends skopeo && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /publish/worker/ ./
USER $APP_UID
ENTRYPOINT ["dotnet", "Nuplane.Portal.Worker.dll"]

FROM docker:28-cli AS docker-tools
FROM mcr.microsoft.com/dotnet/sdk:10.0-noble AS runner
WORKDIR /app
COPY --from=docker-tools /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker-tools /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-buildx
COPY --from=build /publish/runner/ ./
