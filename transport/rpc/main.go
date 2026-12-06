// Native wallets use the same authenticated channel as the packaged browser wallet.
package main

import (
	"bytes"
	"context"
	"encoding/pem"
	"flag"
	"fmt"
	"io"
	"os"
	"silt.network/wallet/transport/channel"
	"time"
)

func run() error {
	endpoint := flag.String("endpoint", "", "released HTTPS endpoint")
	pin := flag.String("certificate", "", "trusted public RPC certificate")
	flag.Parse()
	raw, err := os.ReadFile(*pin)
	if err != nil {
		return err
	}
	block, rest := pem.Decode(raw)
	if block == nil || block.Type != "CERTIFICATE" || len(bytes.TrimSpace(rest)) != 0 {
		return fmt.Errorf("expected one public RPC certificate")
	}
	client, err := channel.New(*endpoint, block.Bytes)
	if err != nil {
		return err
	}
	data, err := io.ReadAll(io.LimitReader(os.Stdin, channel.MaxBody+1))
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	result, err := client.Post(ctx, string(data))
	if err != nil {
		return err
	}
	_, err = os.Stdout.Write(result)
	return err
}
func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
