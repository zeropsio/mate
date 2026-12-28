package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestOwnKeyIsMadeOnceEvenByCallsAtOnce(t *testing.T) {
	folder := filepath.Join(t.TempDir(), "project")
	var wait sync.WaitGroup
	answers := make([]string, 16)
	for i := range answers {
		wait.Add(1)
		go func() {
			defer wait.Done()
			public, err := ownKey(folder)
			if err != nil {
				t.Error(err)
			}
			answers[i] = public
		}()
	}
	wait.Wait()
	for _, answer := range answers {
		if answer == "" || answer != answers[0] {
			t.Fatalf("two keys: %q and %q", answers[0], answer)
		}
	}
	names, _ := os.ReadDir(folder)
	if len(names) != 1 {
		t.Fatalf("left beside the key: %v", names)
	}
	if runtime.GOOS == "windows" {
		return
	}
	for path, want := range map[string]os.FileMode{folder: 0o700, filepath.Join(folder, "key"): 0o600} {
		if info, err := os.Stat(path); err != nil || info.Mode().Perm() != want {
			t.Fatalf("%s: %v %v", path, info.Mode(), err)
		}
	}
}

func TestABrokenKeyIsNeverQuotedNorReplaced(t *testing.T) {
	folder := t.TempDir()
	key := filepath.Join(folder, "key")
	_ = os.WriteFile(key, []byte("half-a-key"), 0o600)
	if _, err := ownKey(folder); err == nil || strings.Contains(err.Error(), "half") {
		t.Fatal(err)
	}
	if text, _ := os.ReadFile(key); string(text) != "half-a-key" {
		t.Fatal("the key was replaced")
	}
}

func writeWay(t *testing.T, folder, peer string, change func(*way)) {
	t.Helper()
	var w way
	w.Project.PublicKey = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
	w.Project.Ipv4.SharedEndpoint = "one.example:1"
	w.Project.Ipv4.Network.Network, w.Project.Ipv4.Network.Gateway = "10.0.4.1/22", "10.0.4.1"
	w.Peer.PublicKey, w.Peer.Ipv4.AssignedIpAddress = peer, "10.0.8.3"
	if change != nil {
		change(&w)
	}
	text, _ := json.Marshal(w)
	if err := os.WriteFile(filepath.Join(folder, "way.json"), text, 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestAWayIsTakenOnlyForItsKey(t *testing.T) {
	folder := t.TempDir()
	public, _ := ownKey(folder)
	writeWay(t, folder, public, nil)
	p, err := readPlan(folder, "way.json")
	if err != nil || len(p.addresses) != 1 || p.inside[0].String() != "10.0.4.0/22" || p.endpoint != "one.example:1" {
		t.Fatalf("%v %v", p.addresses, err)
	}
	writeWay(t, folder, "BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", nil)
	if _, err := readPlan(folder, "way.json"); err == nil {
		t.Fatal("a way of another key was taken")
	}
	writeWay(t, folder, public, func(w *way) { w.Peer.Ipv4.AssignedIpAddress = "" })
	if _, err := readPlan(folder, "way.json"); err == nil {
		t.Fatal("a way without an address was taken")
	}
}

func TestAFolderIsHeldByOne(t *testing.T) {
	folder := t.TempDir()
	first, err := holdFolder(folder, 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := holdFolder(folder, 0); err == nil {
		t.Fatal("held twice")
	}
	time.AfterFunc(200*time.Millisecond, func() { first.Close() })
	second, err := holdFolder(folder, 3*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	second.Close()
}
