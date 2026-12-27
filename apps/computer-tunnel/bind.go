package main

import (
	"errors"
	"net"
	"net/netip"
	"sync"
	"time"

	"golang.zx2c4.com/wireguard/conn"
)

// oneRemote is WireGuard's way out over one UDP socket connected to the project's endpoint: the system drops what
// comes from anywhere else, and since nothing listens, no firewall asks the person about it.
type oneRemote struct {
	remote netip.AddrPort
	mu     sync.Mutex
	socket *net.UDPConn
}

type endpoint struct{ netip.AddrPort }

func (e endpoint) ClearSrc()           {}
func (e endpoint) SrcToString() string { return "" }
func (e endpoint) DstToString() string { return e.String() }
func (e endpoint) DstToBytes() []byte  { b, _ := e.MarshalBinary(); return b }
func (e endpoint) DstIP() netip.Addr   { return e.Addr() }
func (e endpoint) SrcIP() netip.Addr   { return netip.Addr{} }

func (o *oneRemote) now() *net.UDPConn {
	o.mu.Lock()
	defer o.mu.Unlock()
	return o.socket
}

func (o *oneRemote) Open(uint16) ([]conn.ReceiveFunc, uint16, error) {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.socket != nil {
		return nil, 0, conn.ErrBindAlreadyOpen
	}
	socket, err := net.DialUDP("udp", nil, net.UDPAddrFromAddrPort(o.remote))
	if err != nil {
		return nil, 0, err
	}
	_ = socket.SetReadBuffer(4 << 20)
	_ = socket.SetWriteBuffer(4 << 20)
	o.socket = socket
	receive := func(packets [][]byte, sizes []int, from []conn.Endpoint) (int, error) {
		for {
			socket := o.now()
			if socket == nil {
				return 0, net.ErrClosed
			}
			n, err := socket.Read(packets[0])
			if err == nil {
				sizes[0], from[0] = n, endpoint{o.remote}
				return 1, nil
			}
			if !errors.Is(err, net.ErrClosed) {
				time.Sleep(200 * time.Millisecond) // the network said no for now; ssh decides when it is over
			}
		}
	}
	return []conn.ReceiveFunc{receive}, uint16(socket.LocalAddr().(*net.UDPAddr).Port), nil
}

// Send dials again after an error: a computer that moved to another network has another address.
func (o *oneRemote) Send(packets [][]byte, _ conn.Endpoint) error {
	for _, packet := range packets {
		socket := o.now()
		if socket == nil {
			return net.ErrClosed
		}
		if _, err := socket.Write(packet); err == nil {
			continue
		}
		again, err := o.again(socket)
		if err != nil {
			return err
		}
		if _, err := again.Write(packet); err != nil {
			return err
		}
	}
	return nil
}

func (o *oneRemote) again(old *net.UDPConn) (*net.UDPConn, error) {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.socket == nil {
		return nil, net.ErrClosed
	}
	if o.socket != old {
		return o.socket, nil
	}
	socket, err := net.DialUDP("udp", nil, net.UDPAddrFromAddrPort(o.remote))
	if err != nil {
		return nil, err
	}
	o.socket = socket
	old.Close()
	return socket, nil
}

func (o *oneRemote) Close() error {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.socket == nil {
		return nil
	}
	err := o.socket.Close()
	o.socket = nil
	return err
}

func (o *oneRemote) SetMark(uint32) error { return nil }
func (o *oneRemote) BatchSize() int       { return 1 }
func (o *oneRemote) ParseEndpoint(text string) (conn.Endpoint, error) {
	remote, err := netip.ParseAddrPort(text)
	return endpoint{remote}, err
}
