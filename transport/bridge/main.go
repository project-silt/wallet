// The browser-facing proxy can reach only the operator's fixed inner TLS socket.
package main

import (
	"flag"
	"log"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"silt.network/wallet/transport/internal/browserbridge"
	"silt.network/wallet/transport/internal/socket"
)

func main() {
	listen := flag.String("listen", "/run/silt-tls/browser.sock", "private Unix socket for the web ingress")
	target := flag.String("target", "/run/silt-tls/inner-rpc.sock", "fixed inner TLS Unix socket")
	id := flag.String("extension-id", "", "allowed Chrome extension ID")
	site := flag.String("site-origin", "", "exact reader site origin, mutually exclusive with extension-id")
	loopback := flag.String("listen-loopback", "", "optional numeric loopback address for a private reader carrier")
	unpacked := flag.Bool("unpacked-wallets", false, "accept unpacked Chrome wallet origins on a loopback-only public RPC carrier")
	flag.Parse()
	if *unpacked {
		if *id != "" || *site != "" || *loopback == "" {
			log.Fatal("unpacked mode requires a dedicated loopback carrier")
		}
		start(*listen, *loopback, browserbridge.Server(*target, ""))
		return
	}
	if *site != "" {
		u, err := url.Parse(*site)
		if err != nil || u.Hostname() == "" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || u.String() != u.Scheme+"://"+u.Host || (u.Scheme != "https" && !(u.Scheme == "http" && u.Hostname() == "127.0.0.1")) || *id != "" {
			log.Fatal("invalid reader origin")
		}
		start(*listen, *loopback, browserbridge.SiteServer(*target, u))
		return
	}
	if *loopback != "" {
		log.Fatal("reader carrier option requires a site origin")
	}
	if !regexp.MustCompile("^[a-p]{32}$").MatchString(*id) {
		log.Fatal("invalid extension ID")
	}
	ln, err := socket.Listen(*listen)
	if err != nil {
		log.Fatal(err)
	}
	defer ln.Close()
	log.Fatal(browserbridge.Server(*target, *id).Serve(ln))
}

func start(path, address string, srv *http.Server) {
	var ln net.Listener
	var err error
	if address != "" {
		host, _, e := net.SplitHostPort(address)
		if e != nil || host != "127.0.0.1" {
			log.Fatal("reader listener requires numeric loopback")
		}
		ln, err = net.Listen("tcp", address)
	} else {
		ln, err = socket.Listen(path)
	}
	if err != nil {
		log.Fatal(err)
	}
	defer ln.Close()
	log.Fatal(srv.Serve(ln))
}
