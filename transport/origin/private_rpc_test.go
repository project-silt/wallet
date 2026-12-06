package main

import "testing"

func TestPrivateWalletMethods(t *testing.T) {
	for _, raw := range []string{
		`{"method":"state_getReadProof"}`, `[{"method":"chain_getBlock"},{"method":"author_submitExtrinsic"}]`,
	} {
		if _, err := privateWalletRequest([]byte(raw)); err != nil {
			t.Fatal(err)
		}
	}
	for _, raw := range []string{
		`{"method":"silt_privateScpCandidate"}`, `[{"method":"state_call"},{"method":"silt_privateScpImport"}]`,
		`[]`, `[[]]`, `null`,
	} {
		if _, err := privateWalletRequest([]byte(raw)); err == nil {
			t.Fatalf("accepted %s", raw)
		}
	}
}
