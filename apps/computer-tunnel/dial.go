package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/netip"
	"os"
	"strings"
	"time"

	"golang.zx2c4.com/wireguard/device"
	"golang.zx2c4.com/wireguard/tun/netstack"
)

const (
	// The smallest any network must carry whole, so a way that loses large packets carries this one.
	mtu           = 1280
	keepalive     = 25 // seconds; keeps a home router's way back open
	oneEndpoint   = 5 * time.Second
	insideTimeout = 8 * time.Second
	lastWords     = 3 * time.Second
)

// dial joins ssh's stdin and stdout to host:port inside the project's network, until either ends.
func dial(folder, file, host, port, family string) error {
	lock, err := holdFolder(folder, 5*time.Second)
	if err != nil {
		return err
	}
	defer lock.Close()
	p, err := readPlan(folder, file)
	if err != nil {
		return err
	}
	network, stop, err := enter(p)
	if err != nil {
		return err
	}
	defer stop()
	ctx, cancel := context.WithTimeout(context.Background(), insideTimeout)
	defer cancel()
	far, err := network.DialContext(ctx, "tcp"+family, net.JoinHostPort(host, port))
	if err != nil {
		return fmt.Errorf("%s does not answer in the project's network: %w", host, err)
	}
	defer far.Close()

	ended := make(chan struct{}, 2)
	go func() {
		_, _ = io.Copy(far, os.Stdin)
		if half, ok := far.(interface{ CloseWrite() error }); ok {
			_ = half.CloseWrite()
		}
		// ssh is gone; the far end gets a moment to say so too, not for ever on a network that is gone as well
		time.Sleep(lastWords)
		ended <- struct{}{}
	}()
	go func() {
		_, _ = io.Copy(os.Stdout, far)
		ended <- struct{}{}
	}()
	<-ended
	return nil
}

// enter brings the tunnel up over the first of the endpoint's addresses that answers.
func enter(p plan) (*netstack.Net, func(), error) {
	ctx, cancel := context.WithTimeout(context.Background(), oneEndpoint)
	defer cancel()
	host, port, err := net.SplitHostPort(p.endpoint)
	if err != nil {
		return nil, nil, errors.New("the project's endpoint cannot be read")
	}
	number, err := net.DefaultResolver.LookupPort(ctx, "udp", port)
	if err != nil {
		return nil, nil, errors.New("the project's endpoint cannot be read")
	}
	found, err := net.DefaultResolver.LookupNetIP(ctx, "ip", host)
	if err != nil {
		return nil, nil, fmt.Errorf("Zerops cannot be found on this network: %w", err)
	}
	for _, address := range found {
		remote := netip.AddrPortFrom(address.Unmap(), uint16(number))
		network, stop, err := overOne(p, remote)
		if err == nil {
			return network, stop, nil
		}
	}
	return nil, nil, fmt.Errorf("no answer over UDP from %s", p.endpoint) // read by host/way.ts
}

func overOne(p plan, remote netip.AddrPort) (*netstack.Net, func(), error) {
	tun, network, err := netstack.CreateNetTUN(p.addresses, p.names, mtu)
	if err != nil {
		return nil, nil, err
	}
	dev := device.NewDevice(tun, &oneRemote{remote: remote}, device.NewLogger(device.LogLevelSilent, ""))
	var set strings.Builder
	fmt.Fprintf(&set, "private_key=%s\npublic_key=%s\nendpoint=%s\npersistent_keepalive_interval=%d\n", p.private, p.peer, remote, keepalive)
	for _, inside := range p.inside {
		fmt.Fprintf(&set, "allowed_ip=%s\n", inside)
	}
	err = dev.IpcSet(set.String())
	if err == nil {
		err = dev.Up()
	}
	if err == nil && !greeted(dev, oneEndpoint) {
		err = errors.New("no answer")
	}
	if err != nil {
		dev.Close()
		return nil, nil, err
	}
	return network, dev.Close, nil
}

// greeted waits for the project's first answer. What IpcGet returns holds the key and goes nowhere.
func greeted(dev *device.Device, within time.Duration) bool {
	for end := time.Now().Add(within); time.Now().Before(end); time.Sleep(20 * time.Millisecond) {
		state, err := dev.IpcGet()
		if err == nil && strings.Contains(state, "last_handshake_time_sec=") && !strings.Contains(state, "last_handshake_time_sec=0\n") {
			return true
		}
	}
	return false
}
