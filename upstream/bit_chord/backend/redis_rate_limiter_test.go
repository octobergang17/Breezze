package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"
)

func redisTestClients(t *testing.T) (*redis.Client, *redis.Client, string) {
	t.Helper()
	connection := os.Getenv("BREEZZE_TEST_REDIS_URL")
	if connection == "" {
		t.Skip("set BREEZZE_TEST_REDIS_URL to an isolated Redis for integration tests")
	}
	var entropy [8]byte
	if _, err := rand.Read(entropy[:]); err != nil {
		t.Fatal(err)
	}
	namespace := "test-" + hex.EncodeToString(entropy[:])
	open := func() *redis.Client {
		client, err := openRateLimitRedis(connection, namespace)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = client.Close() })
		return client
	}
	return open(), open(), namespace
}

func TestRedisRateLimitSharesQuotaAcrossClients(t *testing.T) {
	first, second, namespace := redisTestClients(t)
	replicas := []*redisRateLimiter{
		newRedisRateLimiter(first, namespace, "create", time.Minute, 4, 8),
		newRedisRateLimiter(second, namespace, "create", time.Minute, 4, 8),
	}
	defer first.Del(t.Context(), replicas[0].keys...)
	presence := newRedisRateLimiter(second, namespace, "presence", time.Minute, 4, 8)
	defer second.Del(t.Context(), presence.keys...)

	addresses := []string{"2001:db8::a", "2001:0db8:0:0:0:0:0:000a"}
	var granted atomic.Int32
	var requests sync.WaitGroup
	for call := range 24 {
		requests.Go(func() {
			allowed, err := replicas[call%len(replicas)].check(t.Context(), addresses[call%len(addresses)])
			if err != nil {
				t.Errorf("shared quota request failed: %v", err)
			} else if allowed {
				granted.Add(1)
			}
		})
	}
	requests.Wait()
	if got := granted.Load(); got != 4 {
		t.Fatalf("two clients granted %d requests, expected 4 in total", got)
	}
	if allowed, err := presence.check(t.Context(), addresses[0]); !allowed || err != nil {
		t.Fatalf("creation quota affected the presence bucket: granted=%t err=%v", allowed, err)
	}
}

func TestRedisRateLimitBoundsCapacityAndExpirationWork(t *testing.T) {
	first, second, namespace := redisTestClients(t)
	const capacity = 40
	limiter := newRedisRateLimiter(first, namespace, "create", time.Hour, 1, capacity)
	defer first.Del(t.Context(), limiter.keys...)
	for n := range capacity {
		if allowed, err := limiter.check(t.Context(), fmt.Sprint(n)); !allowed || err != nil {
			t.Fatalf("client %d should fit: granted=%t err=%v", n, allowed, err)
		}
	}
	if allowed, err := limiter.check(t.Context(), "overflow"); allowed || err != nil {
		t.Fatalf("full Redis table granted a new slot: granted=%t err=%v", allowed, err)
	}

	clients, err := second.ZRange(t.Context(), limiter.keys[0], 0, -1).Result()
	if err != nil {
		t.Fatal(err)
	}
	expired := make([]redis.Z, 0, len(clients))
	for _, client := range clients {
		expired = append(expired, redis.Z{Score: 1, Member: client})
	}
	if err := second.ZAdd(t.Context(), limiter.keys[0], expired...).Err(); err != nil {
		t.Fatal(err)
	}
	if allowed, err := limiter.check(t.Context(), "new-window"); !allowed || err != nil {
		t.Fatalf("expired windows did not free capacity: granted=%t err=%v", allowed, err)
	}
	for index, key := range limiter.keys {
		var count *redis.IntCmd
		if index == 0 {
			count = first.ZCard(t.Context(), key)
		} else {
			count = first.HLen(t.Context(), key)
		}
		if got, err := count.Result(); got != capacity-32+1 || err != nil {
			t.Fatalf("expected one cleanup batch plus the new entry: got=%d err=%v", got, err)
		}
		if ttl, err := first.PTTL(t.Context(), key).Result(); ttl <= 0 || ttl > time.Hour || err != nil {
			t.Fatalf("quota state was not given a bounded lifetime: ttl=%s err=%v", ttl, err)
		}
	}
}

func TestRedisRateLimitDropsIdleQuotaState(t *testing.T) {
	first, _, namespace := redisTestClients(t)
	limiter := newRedisRateLimiter(first, namespace, "create", 150*time.Millisecond, 1, 1)
	defer first.Del(t.Context(), limiter.keys...)
	if allowed, err := limiter.check(t.Context(), "first"); !allowed || err != nil {
		t.Fatalf("initial request failed: granted=%t err=%v", allowed, err)
	}

	tick := time.NewTicker(20 * time.Millisecond)
	defer tick.Stop()
	deadline := time.NewTimer(3 * time.Second)
	defer deadline.Stop()
	for {
		remaining, err := first.Exists(t.Context(), limiter.keys...).Result()
		if err != nil {
			t.Fatal(err)
		}
		if remaining == 0 {
			break
		}
		select {
		case <-tick.C:
		case <-deadline.C:
			t.Fatal("idle quota state did not expire")
		}
	}
	if allowed, err := limiter.check(t.Context(), "second"); !allowed || err != nil {
		t.Fatalf("a new client could not use the expired slot: granted=%t err=%v", allowed, err)
	}
}

func TestRedisRateLimitFailsClosedOnStalledStore(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	stopped := make(chan struct{})
	defer close(stopped)
	go func() {
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			go func() {
				<-stopped
				_ = conn.Close()
			}()
		}
	}()
	client, err := openRateLimitRedis("redis://"+listener.Addr().String(), "timeout")
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	original := createLimiter
	createLimiter = newRedisRateLimiter(client, "timeout", "create", time.Minute, 2, 8)
	defer func() { createLimiter = original }()

	response := httptest.NewRecorder()
	start := time.Now()
	handleCreateParty(response, httptest.NewRequest(http.MethodPost, "/api/parties", strings.NewReader("{}")))
	if response.Code != http.StatusServiceUnavailable || !strings.Contains(response.Body.String(), "rate_limit_unavailable") {
		t.Fatalf("quota error should return a sanitized 503: code=%d body=%s", response.Code, response.Body.String())
	}
	if elapsed := time.Since(start); elapsed > 3*sharedRateLimitTimeout {
		t.Fatalf("quota check did not stop near its deadline: %v", elapsed)
	}
}

func TestRedisReadinessDoesNotExposeConnectionErrors(t *testing.T) {
	original := rateLimitReady
	rateLimitReady = func(_ context.Context) error { return errors.New("internal socket detail") }
	defer func() { rateLimitReady = original }()
	ready := httptest.NewRecorder()
	handleReadyz(ready, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if ready.Code != http.StatusServiceUnavailable || strings.Contains(ready.Body.String(), "internal socket detail") {
		t.Fatalf("expected a sanitized readiness failure: code=%d", ready.Code)
	}
	health := httptest.NewRecorder()
	handleHealthz(health, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if health.Code != http.StatusOK {
		t.Fatalf("expected successful liveness during a quota-store failure: status=%d", health.Code)
	}
}
