// Package socket creates private gateway sockets which survive supervised restarts.
package socket

import (
	"errors"
	"fmt"
	"net"
	"os"
	"syscall"
)

type Listener struct {
	net.Listener
	lock *os.File
}

func (l *Listener) Close() error {
	err := l.Listener.Close()
	l.lock.Close()
	return err
}

// Listen holds a per-path lock before replacing a Unix socket left by a stopped
// instance. Its directory is a private operator-owned volume.
func Listen(path string) (*Listener, error) {
	lock, err := os.OpenFile(path+".lock", os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	ok := false
	defer func() {
		if !ok {
			lock.Close()
		}
	}()
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		return nil, fmt.Errorf("gateway socket is in use: %w", err)
	}
	stat, err := os.Lstat(path)
	if err == nil {
		if stat.Mode()&os.ModeSocket == 0 {
			return nil, fmt.Errorf("expected a Unix socket at %s", path)
		}
		if err := os.Remove(path); err != nil {
			return nil, err
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	ln, err := net.Listen("unix", path)
	if err != nil {
		return nil, err
	}
	if err := os.Chmod(path, 0660); err != nil {
		ln.Close()
		return nil, err
	}
	ok = true
	return &Listener{ln, lock}, nil
}
