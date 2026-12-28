package main

import (
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// way is what Zerops answers for this computer's public key (POST or GET /project/{id}/vpn), as it answers it.
type way struct {
	Project struct {
		PublicKey string `json:"publicKey"`
		Ipv4      side   `json:"ipv4"`
		Ipv6      side   `json:"ipv6"`
	} `json:"project"`
	Peer struct {
		PublicKey string `json:"publicKey"`
		Ipv4      own    `json:"ipv4"`
		Ipv6      own    `json:"ipv6"`
	} `json:"peer"`
}

type side struct {
	Network struct {
		Network string `json:"network"`
		Gateway string `json:"gateway"`
	} `json:"network"`
	SharedEndpoint string `json:"sharedEndpoint"`
}

type own struct {
	AssignedIpAddress string `json:"assignedIpAddress"`
}

// plan is a way checked and ready for a device.
type plan struct {
	private, peer string // hex
	addresses     []netip.Addr
	names         []netip.Addr // the project's own name servers
	inside        []netip.Prefix
	endpoint      string
}

// ownKey answers the public half of the folder's key, made at the first call.
func ownKey(folder string) (string, error) {
	if err := os.MkdirAll(folder, 0o700); err != nil {
		return "", err
	}
	private, err := readKey(folder)
	if errors.Is(err, fs.ErrNotExist) {
		if private, err = ecdh.X25519().GenerateKey(rand.Reader); err != nil {
			return "", err
		}
		// Linked into place whole: of two first calls at once one key stands and both answer it.
		tmp, err := os.CreateTemp(folder, "key-")
		if err != nil {
			return "", err
		}
		defer os.Remove(tmp.Name())
		_, err = tmp.WriteString(base64.StdEncoding.EncodeToString(private.Bytes()) + "\n")
		if err = errors.Join(err, tmp.Sync(), tmp.Close()); err != nil {
			return "", err
		}
		if err = os.Link(tmp.Name(), filepath.Join(folder, "key")); err != nil && !errors.Is(err, fs.ErrExist) {
			return "", err
		}
		if private, err = readKey(folder); err != nil {
			return "", err
		}
	} else if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(private.PublicKey().Bytes()), nil
}

// readKey's errors never quote the file.
func readKey(folder string) (*ecdh.PrivateKey, error) {
	text, err := os.ReadFile(filepath.Join(folder, "key"))
	if err != nil {
		return nil, err
	}
	raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(text)))
	if err != nil {
		return nil, errors.New("this computer's key cannot be read")
	}
	private, err := ecdh.X25519().NewPrivateKey(raw)
	if err != nil {
		return nil, errors.New("this computer's key cannot be read")
	}
	return private, nil
}

// readPlan checks the way that stands in the folder's file.
func readPlan(folder, file string) (plan, error) {
	var p plan
	private, err := readKey(folder)
	if err != nil {
		return p, err
	}
	text, err := os.ReadFile(filepath.Join(folder, file))
	if err != nil {
		return p, err
	}
	var w way
	if err := json.Unmarshal(text, &w); err != nil {
		return p, errors.New("way.json cannot be read")
	}
	if w.Peer.PublicKey != base64.StdEncoding.EncodeToString(private.PublicKey().Bytes()) {
		return p, errors.New("way.json is for another key")
	}
	peer, err := base64.StdEncoding.DecodeString(w.Project.PublicKey)
	if err != nil || len(peer) != 32 {
		return p, errors.New("way.json names no project key")
	}
	p.private, p.peer = hex.EncodeToString(private.Bytes()), hex.EncodeToString(peer)
	for _, f := range []struct {
		own  own
		side side
	}{{w.Peer.Ipv4, w.Project.Ipv4}, {w.Peer.Ipv6, w.Project.Ipv6}} {
		address, err := address(f.own.AssignedIpAddress)
		gateway, err2 := netip.ParseAddr(f.side.Network.Gateway)
		inside, err3 := netip.ParsePrefix(f.side.Network.Network)
		if errors.Join(err, err2, err3) != nil {
			continue // a project with one family only
		}
		p.addresses = append(p.addresses, address)
		p.names = append(p.names, gateway)
		p.inside = append(p.inside, inside.Masked())
		if p.endpoint == "" {
			p.endpoint = f.side.SharedEndpoint
		}
	}
	if len(p.addresses) == 0 || p.endpoint == "" {
		return p, errors.New("way.json names no address or endpoint")
	}
	return p, nil
}

func address(text string) (netip.Addr, error) {
	bare, _, _ := strings.Cut(text, "/")
	return netip.ParseAddr(bare)
}

// holdFolder takes the folder for this process's life. The dial before it ends within seconds of its ssh, so a held
// folder is waited for a moment.
func holdFolder(folder string, wait time.Duration) (*os.File, error) {
	file, err := os.OpenFile(filepath.Join(folder, "lock"), os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	for end := time.Now().Add(wait); ; time.Sleep(100 * time.Millisecond) {
		if err = lockFile(file); err == nil {
			return file, nil
		}
		if time.Now().After(end) {
			file.Close()
			return nil, errors.New("another connection to this project is open on this computer")
		}
	}
}
