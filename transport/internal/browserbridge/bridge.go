// Package browserbridge carries TLS records to a fixed Unix socket.
package browserbridge

import (
	"context"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/coder/websocket"
)

var extensionOrigin = regexp.MustCompile(`^chrome-extension://[a-p]{32}$`)

// Server accepts a single extension ID on public ingress. An empty ID permits
// local development extensions, whose IDs depend on their installation paths.
func Server(target, id string) *http.Server {
	return server(target, func(origins []string) (string, bool) {
		if len(origins) == 0 {
			return id, true
		}
		if len(origins) != 1 || !extensionOrigin.MatchString(origins[0]) || (id != "" && origins[0] != "chrome-extension://"+id) {
			return "", false
		}
		return strings.TrimPrefix(origins[0], "chrome-extension://"), true
	})
}

// SiteServer restricts the reader's carrier to one exact configured site origin.
func SiteServer(target string, origin *url.URL) *http.Server {
	return server(target, func(origins []string) (string, bool) {
		return origin.Host, len(origins) == 1 && origins[0] == origin.String()
	})
}

func server(target string, authorize func([]string) (string, bool)) *http.Server {
	slots := make(chan struct{}, 256)
	server := &http.Server{ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16384}
	server.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		approved, ok := authorize(r.Header.Values("Origin"))
		if !ok || r.Method != "GET" || r.URL.RequestURI() != "/pq-rpc" {
			http.Error(w, "invalid transport origin or request", 403)
			return
		}
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
		default:
			http.Error(w, "busy", 503)
			return
		}
		upstream, err := net.DialTimeout("unix", target, 3*time.Second)
		if err != nil {
			http.Error(w, "RPC unavailable", 503)
			return
		}
		defer upstream.Close()
		ws, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: []string{approved}})
		if err != nil {
			return
		}
		defer ws.CloseNow()
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
		defer cancel()
		stream := websocket.NetConn(ctx, ws, websocket.MessageBinary)
		ws.SetReadLimit(65536)
		done := make(chan struct{}, 2)
		go func() { io.Copy(upstream, stream); done <- struct{}{} }()
		go func() { io.Copy(stream, upstream); done <- struct{}{} }()
		select {
		case <-done:
		case <-ctx.Done():
		}
	})
	return server
}
