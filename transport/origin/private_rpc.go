package main

import (
	"bytes"
	"encoding/json"
	"errors"
)

// Only wallet and reader operations cross the private node's shared RPC gateway.
// Re-encode the approved object so downstream JSON parsers see the same method.
func privateWalletRequest(body []byte) ([]byte, error) {
	trimmed := bytes.TrimSpace(body)
	if len(trimmed) != 0 && trimmed[0] == '[' {
		var batch []json.RawMessage
		if err := json.Unmarshal(trimmed, &batch); err != nil || len(batch) == 0 {
			return nil, errors.New("invalid RPC batch")
		}
		for i, item := range batch {
			approved, err := privateWalletMethod(item)
			if err != nil {
				return nil, err
			}
			batch[i] = approved
		}
		return json.Marshal(batch)
	}
	return privateWalletMethod(trimmed)
}

func privateWalletMethod(raw []byte) ([]byte, error) {
	var request map[string]json.RawMessage
	if err := json.Unmarshal(raw, &request); err != nil {
		return nil, err
	}
	for field := range request {
		switch field {
		case "jsonrpc", "method", "id", "params":
		default:
			return nil, errors.New("unknown RPC field")
		}
	}
	var method string
	if err := json.Unmarshal(request["method"], &method); err != nil {
		return nil, err
	}
	switch method {
	case "chain_getBlock", "chain_getBlockHash", "chain_getHeader", "chain_getFinalizedHead",
		"state_call", "state_getStorage", "state_getStorageHash", "state_getStorageSize", "state_getKeysPaged",
		"state_getMetadata", "state_getRuntimeVersion", "state_getReadProof", "state_queryStorageAt",
		"system_accountNextIndex", "system_chain", "system_chainType", "system_health",
		"system_name", "system_properties", "system_version", "payment_queryInfo",
		"payment_queryFeeDetails", "silt_electionManifest", "author_submitExtrinsic":
		return json.Marshal(request)
	default:
		return nil, errors.New("method unavailable on the private wallet gateway")
	}
}
