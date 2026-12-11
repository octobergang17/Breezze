package main

import (
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestRateLimiterSharesQuotaAcrossConcurrentCalls(t *testing.T) {
	const quota, capacity = 4, 8
	limiter := newIPRateLimiter(time.Minute, quota, capacity)
	var granted atomic.Int32
	start := make(chan struct{})
	var requests sync.WaitGroup
	for range 100 {
		requests.Go(func() {
			<-start
			if limiter.Allow("same-client") {
				granted.Add(1)
			}
		})
	}
	close(start)
	requests.Wait()
	if got := granted.Load(); got != quota {
		t.Fatalf("concurrent calls granted %d requests, expected %d", got, quota)
	}
}
