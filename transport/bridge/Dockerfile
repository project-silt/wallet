# Build from the transport directory. The final image contains only the record bridge.
FROM golang:1.27.4-bookworm@sha256:ce59b41415e2524ae99926fe1f37ce48ba8c194dcbd2a56a65436cdcefa2bd34 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY bridge ./bridge
COPY internal ./internal
RUN CGO_ENABLED=0 go build -mod=readonly -trimpath -buildvcs=false -ldflags="-s -w" -o /bridge ./bridge
FROM scratch
COPY --from=build /bridge /bridge
ENTRYPOINT ["/bridge"]
