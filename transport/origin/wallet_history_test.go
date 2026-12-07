package main

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestWalletHistory(t *testing.T) {
	account := "0x" + strings.Repeat("12", 32)
	body := []byte(fmt.Sprintf(`{"jsonrpc":"2.0","method":"silt_walletAccountHistory","params":["%s","a&b"],"id":7}`, account))
	for _, status := range []int{200, 409, 500} {
		backend := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != "/history/v1/accounts/"+account || r.URL.Query().Get("cursor") != "a&b" || r.URL.Query().Get("limit") != "20" {
				t.Error("wrong backend query")
			}
			w.WriteHeader(status)
			fmt.Fprint(w, `{"activity":[]}`)
		}))
		transport := &http.Transport{DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			if addr != "127.0.0.1:8796" {
				t.Error("wrong history index")
			}
			return (&net.Dialer{}).DialContext(ctx, network, backend.Listener.Addr().String())
		}}
		result := httptest.NewRecorder()
		if !serveWalletHistory(result, httptest.NewRequest("POST", "/", nil), transport, body) {
			t.Fatal("history not handled")
		}
		backend.Close()
		if status == 500 && result.Code != 502 || status != 500 && (result.Code != 200 || !strings.Contains(result.Body.String(), fmt.Sprintf(`"status":%d`, status))) {
			t.Fatalf("unexpected response for backend %d: %v", status, result)
		}
	}
}
