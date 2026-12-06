//go:build js && wasm

package main

import (
	"context"
	"encoding/base64"
	"syscall/js"
	"time"

	"silt.network/wallet/transport/channel"
)

func main() {
	var client *channel.Client
	js.Global().Set("siltInitTLS", js.FuncOf(func(_ js.Value, args []js.Value) any {
		cert, err := base64.StdEncoding.DecodeString(args[1].String())
		if err != nil {
			return err.Error()
		}
		client, err = channel.NewBrowser(args[0].String(), cert)
		if err != nil {
			return err.Error()
		}
		return nil
	}))
	js.Global().Set("siltRequestTLS", js.FuncOf(func(_ js.Value, args []js.Value) any {
		body, done := args[0].String(), args[1]
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
			defer cancel()
			data, err := client.Post(ctx, body)
			if err != nil {
				done.Invoke(err.Error(), nil)
				return
			}
			result := js.Global().Get("Uint8Array").New(len(data))
			js.CopyBytesToJS(result, data)
			done.Invoke(nil, result)
		}()
		return nil
	}))
	js.Global().Call("siltTLSReady")
	select {}
}
