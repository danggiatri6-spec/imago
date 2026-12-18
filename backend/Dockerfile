FROM golang:1.23-alpine AS build
WORKDIR /src/backend

COPY backend/go.mod backend/go.sum ./
RUN go mod download

COPY backend/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/imago-api ./cmd/api \
    && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/imago-migrate ./cmd/migrate

FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=build --chown=nonroot:nonroot /out/imago-api /app/imago-api
COPY --from=build --chown=nonroot:nonroot /out/imago-migrate /app/imago-migrate
EXPOSE 8080
CMD ["/app/imago-api"]
