package socket

import (
	"net"
	"testing"
)

func TestRecoverStaleSocketAndRejectConcurrentOwner(t *testing.T) {
	t.Chdir(t.TempDir())
	path := "rpc"
	stale, err := net.ListenUnix("unix", &net.UnixAddr{Name: path, Net: "unix"})
	if err != nil {
		t.Fatal(err)
	}
	stale.SetUnlinkOnClose(false)
	if err = stale.Close(); err != nil {
		t.Fatal(err)
	}
	active, err := Listen(path)
	if err != nil {
		t.Fatal(err)
	}
	defer active.Close()
	if duplicate, err := Listen(path); err == nil {
		duplicate.Close()
		t.Fatal("duplicate gateway accepted")
	}
	client, err := net.Dial("unix", path)
	if err != nil {
		t.Fatal(err)
	}
	client.Close()
}
