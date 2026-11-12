# =============================================================================
# Lensi Go Backend Server - Railway Deployment Dockerfile
# =============================================================================
FROM golang:1.23-alpine AS builder

WORKDIR /app
RUN apk add --no-cache git ca-certificates

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-w -s" -o /lensi-server ./cmd/api

FROM alpine:3.20
WORKDIR /app
RUN apk add --no-cache ca-certificates tzdata

COPY --from=builder /lensi-server /app/lensi-server

ENV PORT=8080
EXPOSE 8080

CMD ["/app/lensi-server"]
