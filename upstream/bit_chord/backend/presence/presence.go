// Package presence counts how many app installs are open right now.
//
// Each open app sends a small heartbeat every few minutes. Session-aware apps
// can send heartbeats from several windows without inflating the install count.
// The tracker caps active leases and recently closed sessions together.
// Reads never take the lock: Sweep publishes the counts and Counts loads them.
package presence

import (
	"encoding/hex"
	"sync"
	"sync/atomic"
	"time"
)

type Platform uint8

const (
	Android Platform = iota + 1
	PC
	Browser
)

// ParsePlatform accepts only the platforms BitChord ships on.
func ParsePlatform(s string) (Platform, bool) {
	switch s {
	case "android":
		return Android, true
	case "pc":
		return PC, true
	case "browser":
		return Browser, true
	}
	return 0, false
}

// ParseID accepts a canonical UUID (8-4-4-4-12 hex digits, either case).
func ParseID(s string) ([16]byte, bool) {
	var id [16]byte
	if len(s) != 36 || s[8] != '-' || s[13] != '-' || s[18] != '-' || s[23] != '-' {
		return id, false
	}
	compact := s[0:8] + s[9:13] + s[14:18] + s[19:23] + s[24:36]
	if _, err := hex.Decode(id[:], []byte(compact)); err != nil {
		return id, false
	}
	return id, true
}

type Counts struct {
	Online    int   `json:"online"`
	Android   int   `json:"android"`
	PC        int   `json:"pc"`
	Browser   int   `json:"browser"`
	UpdatedAt int64 `json:"updatedAt"`
}

type entry struct {
	lastMs   int64
	platform Platform
	closed   bool
}

type leaseKey struct {
	install [16]byte
	session [16]byte
}

type Tracker struct {
	mu         sync.Mutex
	seen       map[leaseKey]entry
	windowMs   int64
	maxEntries int
	counts     atomic.Pointer[Counts]
}

// NewTracker counts an install as open for window after its last ping.
// maxEntries bounds all leases, including recently closed sessions.
func NewTracker(window time.Duration, maxEntries int) *Tracker {
	t := &Tracker{
		seen:       make(map[leaseKey]entry),
		windowMs:   window.Milliseconds(),
		maxEntries: maxEntries,
	}
	t.counts.Store(&Counts{})
	return t
}

func (t *Tracker) Ping(id [16]byte, platform Platform, nowMs int64) {
	t.update(leaseKey{install: id}, entry{lastMs: nowMs, platform: platform})
}

// Close forgets a legacy lease immediately. Leases with session IDs remain open.
func (t *Tracker) Close(id [16]byte) {
	t.mu.Lock()
	delete(t.seen, leaseKey{install: id})
	t.mu.Unlock()
}

// Closed leases outlive the request timeouts so a delayed heartbeat from a
// stopped session cannot reopen it. A new window or opt-in uses its own ID.
const closedLeaseWindow = time.Minute

func (t *Tracker) UpdateSession(id, session [16]byte, platform Platform, open bool, nowMs int64) {
	t.update(leaseKey{install: id, session: session}, entry{lastMs: nowMs, platform: platform, closed: !open})
}

func (t *Tracker) update(key leaseKey, next entry) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if previous, known := t.seen[key]; known {
		if previous.closed && next.lastMs-previous.lastMs <= closedLeaseWindow.Milliseconds() {
			return
		}
		if next.lastMs < previous.lastMs {
			next.lastMs = previous.lastMs
		}
	} else if t.maxEntries > 0 && len(t.seen) >= t.maxEntries {
		return
	}
	t.seen[key] = next
}

// Sweep drops installs that missed their window and publishes the new counts.
func (t *Tracker) Sweep(nowMs int64) {
	cutoff := nowMs - t.windowMs
	closedCutoff := nowMs - closedLeaseWindow.Milliseconds()
	c := Counts{UpdatedAt: nowMs}
	openInstalls := make(map[[16]byte]entry)
	t.mu.Lock()
	for key, e := range t.seen {
		if e.closed {
			if e.lastMs < closedCutoff {
				delete(t.seen, key)
			}
			continue
		}
		if e.lastMs < cutoff {
			delete(t.seen, key)
			continue
		}
		previous, known := openInstalls[key.install]
		if !known || e.lastMs > previous.lastMs || (e.lastMs == previous.lastMs && e.platform < previous.platform) {
			openInstalls[key.install] = e
		}
	}
	for _, e := range openInstalls {
		switch e.platform {
		case Android:
			c.Android++
		case PC:
			c.PC++
		case Browser:
			c.Browser++
		}
	}
	c.Online = c.Android + c.PC + c.Browser
	t.counts.Store(&c)
	t.mu.Unlock()
}

// Counts returns the figures from the last Sweep.
func (t *Tracker) Counts() Counts {
	return *t.counts.Load()
}
