// Package channel carries standard TLS 1.3 over a browser-compatible WebSocket.
package channel

import (
	"bytes"
	"context"
	"crypto/mldsa"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/coder/websocket"
)

const MaxBody = 8 << 20

type Client struct {
	endpoint  string
	transport *http.Transport
}

func New(endpoint string, der []byte) (*Client, error) {
	return newClient(endpoint, der, false)
}

// NewBrowser uses WebSocket as a byte carrier, including for pinned loopback TLS.
func NewBrowser(endpoint string, der []byte) (*Client, error) {
	return newClient(endpoint, der, true)
}

func newClient(endpoint string, der []byte, browser bool) (*Client, error) {
	u, err := url.Parse(endpoint)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || u.Path != "/" {
		return nil, errors.New("expected an HTTPS RPC origin on port 443")
	}
	// The private launcher publishes direct, pinned TLS on its host loopback
	// port and Docker DNS name. Public wallets use the authenticated WebSocket carrier.
	direct := u.Port() != "" && (net.ParseIP(u.Hostname()).IsLoopback() || strings.HasSuffix(u.Hostname(), ".silt-private.test"))
	if u.Port() != "" && !direct {
		return nil, errors.New("custom RPC ports require loopback or a private launcher DNS name")
	}
	cert, err := x509.ParseCertificate(der)
	if err != nil {
		return nil, err
	}
	key, ok := cert.PublicKey.(*mldsa.PublicKey)
	if !ok || key.Parameters() != mldsa.MLDSA65() || cert.IsCA {
		return nil, errors.New("the RPC pin must be an ML-DSA-65 endpoint certificate")
	}
	if err := cert.VerifyHostname(u.Hostname()); err != nil {
		return nil, err
	}
	roots := x509.NewCertPool()
	roots.AddCert(cert)
	config := &tls.Config{RootCAs: roots, ServerName: u.Hostname(),
		MinVersion: tls.VersionTLS13, MaxVersion: tls.VersionTLS13,
		CurvePreferences: []tls.CurveID{tls.X25519MLKEM768},
		VerifyConnection: func(s tls.ConnectionState) error {
			if s.CurveID != tls.X25519MLKEM768 || len(s.PeerCertificates) == 0 || !bytes.Equal(s.PeerCertificates[0].Raw, cert.Raw) {
				return errors.New("RPC certificate or negotiated key exchange differs from the release")
			}
			return nil
		},
	}
	carrier := "wss://" + u.Host + "/pq-rpc"
	if browser && direct {
		if u.Hostname() != "127.0.0.1" {
			return nil, errors.New("private browser carrier requires numeric loopback")
		}
		carrier = "ws://" + u.Host + "/pq-rpc"
	}
	transport := &http.Transport{MaxConnsPerHost: 8, MaxIdleConnsPerHost: 8, IdleConnTimeout: 30 * time.Second,
		MaxResponseHeaderBytes: 16384, DisableCompression: true,
		DialTLSContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
			defer cancel()
			if direct && !browser {
				dialer := tls.Dialer{Config: config}
				return dialer.DialContext(ctx, "tcp", u.Host)
			}
			ws, _, err := websocket.Dial(ctx, carrier, nil)
			if err != nil {
				return nil, err
			}
			stream := websocket.NetConn(context.Background(), ws, websocket.MessageBinary)
			ws.SetReadLimit(65536)
			conn := tls.Client(stream, config)
			if err := conn.HandshakeContext(ctx); err != nil {
				ws.CloseNow()
				return nil, err
			}
			return conn, nil
		},
	}
	return &Client{endpoint: endpoint, transport: transport}, nil
}

// RoundTrip never follows redirects or retries a submitted JSON-RPC POST.
func (c *Client) Post(ctx context.Context, body string) ([]byte, error) {
	if len(body) > MaxBody {
		return nil, errors.New("RPC request exceeds wallet limit")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.endpoint, strings.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.transport.RoundTrip(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("RPC returned HTTP %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, MaxBody+1))
	if len(data) > MaxBody {
		return nil, errors.New("RPC response exceeds wallet limit")
	}
	return data, err
}
