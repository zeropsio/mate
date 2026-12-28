// mate-tunnel carries one computer's way into one project's private network, for the Zerops Mate Connector's ssh.
//
//	mate-tunnel key <folder>                 makes this computer's key for the project once; prints its public half
//	mate-tunnel dial <folder> <host> <port>  ssh's ProxyCommand: a byte stream to host:port inside the project's network
//	mate-tunnel try <folder> <host> <port>   the same by a way not taken yet, which stands in "next.json"
//
// The tunnel is WireGuard over a network stack inside this process, so the computer gets no interface, route, name
// server or question for a password, and nothing in the project can open a connection to the computer. Each process has
// one project and a stack of its own: two projects' addresses never stand in one table, so they cannot meet.
//
// The folder is one project's: "key" (the private half, this user's alone, sent nowhere, printed nowhere) and
// "way.json" (what Zerops answers for the public half: addresses, the project's public key and endpoint; no secret).
// One WireGuard key works in one place at a time, so a dial holds the folder's lock for its life.
package main

import (
	"fmt"
	"os"
)

func main() {
	args := os.Args[1:]
	var err error
	switch {
	case len(args) == 2 && args[0] == "key":
		var public string
		if public, err = ownKey(args[1]); err == nil {
			fmt.Println(public)
		}
	case (len(args) == 4 || len(args) == 5) && (args[0] == "dial" || args[0] == "try"):
		file := "way.json"
		if args[0] == "try" {
			file = "next.json"
		}
		family := ""
		if len(args) == 5 {
			family = args[4]
		}
		err = dial(args[1], file, args[2], args[3], family)
	default:
		fmt.Fprintln(os.Stderr, "usage: mate-tunnel key <folder> | mate-tunnel dial|try <folder> <host> <port> [4|6]")
		os.Exit(2)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "mate-tunnel: "+err.Error())
		os.Exit(1)
	}
}
