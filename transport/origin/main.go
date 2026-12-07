// The origin terminates the wallet's inner TLS session beside the isolated node.
package main

import (
	"bytes"
	"context"
	"crypto/mldsa"
	"crypto/tls"
	"flag"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"silt.network/wallet/transport/internal/browserbridge"
	"silt.network/wallet/transport/internal/socket"
	"strconv"
	"time"

	"silt.network/wallet/transport/channel"
)

func main() {
	listen := flag.String("listen", "/run/silt-tls/inner-rpc.sock", "private Unix socket")
	host := flag.String("host", "", "published RPC DNS name")
	file := flag.String("identity", "/link/identity.pem", "combined ML-DSA certificate and private key")
	privatePort := flag.Int("private-port", 0, "allow the private launcher host and loopback host on this explicit port")
	browserSocket := flag.String("private-browser-socket", "", "local wallet carrier Unix socket")
	reader := flag.String("reader-backend-socket", "", "fixed private Unix socket of a read-only explorer backend")
	publicWallet := flag.Bool("public-wallet", false, "restrict public RPC to wallet operations and the local account history index")
	flag.Parse()
	if *publicWallet && (*privatePort != 0 || *reader != "" || *browserSocket != "") {
		log.Fatal("public wallet requires a dedicated origin")
	}
	if *privatePort < 0 || *privatePort > 65535 {
		log.Fatal("invalid private RPC port")
	}
	identity, err := tls.LoadX509KeyPair(*file, *file)
	if err != nil {
		log.Fatal(err)
	}
	key, ok := identity.Leaf.PublicKey.(*mldsa.PublicKey)
	if !ok || key.Parameters() != mldsa.MLDSA65() || identity.Leaf.IsCA || identity.Leaf.VerifyHostname(*host) != nil {
		log.Fatal("invalid RPC identity")
	}
	listener, err := socket.Listen(*listen)
	if err != nil {
		log.Fatal(err)
	}
	defer listener.Close()
	if *browserSocket != "" {
		if *privatePort == 0 {
			log.Fatal("private browser carrier requires a private RPC port")
		}
		carrier, err := socket.Listen(*browserSocket)
		if err != nil {
			log.Fatal(err)
		}
		defer carrier.Close()
		go func() { log.Fatal(browserbridge.Server(*listen, "").Serve(carrier)) }()
	}
	config := &tls.Config{Certificates: []tls.Certificate{identity}, MinVersion: tls.VersionTLS13, MaxVersion: tls.VersionTLS13, CurvePreferences: []tls.CurveID{tls.X25519MLKEM768}}
	local := &http.Transport{MaxConnsPerHost: 64, IdleConnTimeout: 30 * time.Second, MaxResponseHeaderBytes: 16384, DisableCompression: true}
	target := &url.URL{Scheme: "http", Host: "127.0.0.1:9944", Path: "/"}
	if *reader != "" {
		target.Host = "reader.local"
		local.DialContext = func(ctx context.Context, _, _ string) (net.Conn, error) {
			var dialer net.Dialer
			return dialer.DialContext(ctx, "unix", *reader)
		}
	}

	server := http.Server{ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16384}
	server.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		allowed := r.Host == *host
		if *privatePort != 0 {
			port := strconv.Itoa(*privatePort)
			allowed = r.Host == net.JoinHostPort(*host, port) || r.Host == net.JoinHostPort("127.0.0.1", port)
		}
		if !allowed || r.Method != "POST" || r.RequestURI != "/" || r.Header.Get("Content-Type") != "application/json" {
			http.Error(w, "invalid RPC request", 403)
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, channel.MaxBody))
		if err != nil {
			http.Error(w, "invalid RPC body", 413)
			return
		}
		if *publicWallet && serveWalletHistory(w, r, local, body) {
			return
		}
		if *publicWallet || (*privatePort != 0 && *reader == "") {
			body, err = privateWalletRequest(body)
			if err != nil {
				http.Error(w, "method unavailable on private wallet gateway", http.StatusForbidden)
				return
			}
		}
		request, err := http.NewRequestWithContext(r.Context(), "POST", target.String(), bytes.NewReader(body))
		if err != nil {
			http.Error(w, "invalid RPC", 400)
			return
		}
		request.Header.Set("Content-Type", "application/json")
		response, err := local.RoundTrip(request)
		if err != nil {
			http.Error(w, "node unavailable", 502)
			return
		}
		defer response.Body.Close()
		data, err := io.ReadAll(io.LimitReader(response.Body, channel.MaxBody+1))
		if err != nil || len(data) > channel.MaxBody {
			http.Error(w, "invalid RPC response", 502)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(response.StatusCode)
		w.Write(data)
	})
	log.Fatal(server.Serve(tls.NewListener(listener, config)))
}
