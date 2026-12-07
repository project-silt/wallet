package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"regexp"
)

var walletAccount = regexp.MustCompile("^0x[0-9a-f]{64}$")

// Account history has one fixed backend, route and page size. Only the address
// and opaque pagination cursor come from the reader.
func serveWalletHistory(w http.ResponseWriter, r *http.Request, transport *http.Transport, body []byte) bool {
	var call struct {
		Version string            `json:"jsonrpc"`
		Method  string            `json:"method"`
		ID      json.RawMessage   `json:"id"`
		Params  []json.RawMessage `json:"params"`
	}
	if json.Unmarshal(body, &call) != nil || call.Method != "silt_walletAccountHistory" {
		return false
	}
	var account string
	var cursor *string
	if call.Version != "2.0" || len(call.Params) != 2 || json.Unmarshal(call.Params[0], &account) != nil ||
		!walletAccount.MatchString(account) || json.Unmarshal(call.Params[1], &cursor) != nil || (cursor != nil && len(*cursor) > 4096) {
		http.Error(w, "invalid wallet history parameters", 400)
		return true
	}
	query := url.Values{"kind": {"transaction"}, "limit": {"20"}}
	if cursor != nil {
		query.Set("cursor", *cursor)
	}
	req, err := http.NewRequestWithContext(r.Context(), "GET", "http://127.0.0.1:8796/history/v1/accounts/"+account+"?"+query.Encode(), nil)
	if err != nil {
		http.Error(w, "invalid history request", 400)
		return true
	}
	resp, err := transport.RoundTrip(req)
	if err != nil {
		http.Error(w, "history unavailable", 502)
		return true
	}
	defer resp.Body.Close()
	var page json.RawMessage
	if resp.StatusCode == 200 {
		value, err := io.ReadAll(io.LimitReader(resp.Body, (256<<10)+1))
		if err != nil || len(value) > 256<<10 || !json.Valid(value) {
			http.Error(w, "invalid history response", 502)
			return true
		}
		page = value
	} else if resp.StatusCode != 409 {
		http.Error(w, "history unavailable", 502)
		return true
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": call.ID, "result": map[string]any{"status": resp.StatusCode, "page": page}})
	return true
}
