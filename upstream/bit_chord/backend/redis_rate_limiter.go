package main

import (
	"context"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"errors"
	"net/netip"
	"net/url"
	"regexp"
	"time"

	"github.com/redis/go-redis/v9"
)

const sharedRateLimitTimeout = 500 * time.Millisecond

var rateLimitNamespace = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,48}$`)

// Both collections are updated atomically. Redis time puts all replicas on one
// clock. Fixed-length windows expire in insertion order, like the local limiter.
var sharedRateLimitScript = redis.NewScript(`
local expirations, counts = KEYS[1], KEYS[2]
local client, perWindow, capacity, windowMs = ARGV[1], tonumber(ARGV[2]), tonumber(ARGV[3]), tonumber(ARGV[4])
local redisTime = redis.call('TIME')
local now = tonumber(redisTime[1]) * 1000 + math.floor(tonumber(redisTime[2]) / 1000)

if redis.call('ZCARD', expirations) ~= redis.call('HLEN', counts) then
    return redis.error_reply('inconsistent rate-limit state')
end

-- Limit work even when a full table of windows expires together.
local expired = redis.call('ZRANGEBYSCORE', expirations, '-inf', now, 'LIMIT', 0, 32)
if #expired > 0 then
    redis.call('ZREM', expirations, unpack(expired))
    redis.call('HDEL', counts, unpack(expired))
end

local endsAt = redis.call('ZSCORE', expirations, client)
local count = redis.call('HGET', counts, client)
if (endsAt and not count) or (count and not endsAt) then
    return redis.error_reply('inconsistent client rate-limit state')
end
if endsAt and tonumber(endsAt) > now then
    if tonumber(count) >= perWindow then
        return 0
    end
    redis.call('HINCRBY', counts, client, 1)
    return 1
end
if not endsAt and redis.call('ZCARD', expirations) >= capacity then
    return 0
end

local expiresAt = now + windowMs
redis.call('ZADD', expirations, expiresAt, client)
redis.call('PEXPIREAT', expirations, expiresAt)
redis.call('HSET', counts, client, 1)
redis.call('PEXPIREAT', counts, expiresAt)
return 1
`)

type requestRateLimiter interface {
	check(context.Context, string) (bool, error)
}

func (l *ipRateLimiter) check(_ context.Context, ip string) (bool, error) {
	return l.Allow(ip), nil
}

type redisRateLimiter struct {
	client *redis.Client
	keys   []string
	window time.Duration
	limit  int
	maxIPs int
}

func newRedisRateLimiter(client *redis.Client, namespace, bucket string, window time.Duration, limit, maxIPs int) *redisRateLimiter {
	// A hash tag keeps both keys in the same Redis slot.
	key := "breezze:jam:rate-limit:{" + namespace + ":" + bucket + "}"
	return &redisRateLimiter{
		client: client,
		keys:   []string{key + ":expires", key + ":counts"},
		window: window,
		limit:  limit,
		maxIPs: maxIPs,
	}
}

func (l *redisRateLimiter) check(ctx context.Context, ip string) (bool, error) {
	if l.limit <= 0 {
		return true, nil
	}
	ctx, cancel := context.WithTimeout(ctx, sharedRateLimitTimeout)
	defer cancel()
	if address, err := netip.ParseAddr(ip); err == nil {
		ip = address.Unmap().String()
	}
	hash := sha256.Sum256([]byte(ip))
	result, err := sharedRateLimitScript.Run(ctx, l.client, l.keys, hex.EncodeToString(hash[:]), l.limit, l.maxIPs, l.window.Milliseconds()).Int()
	if err != nil {
		return false, err
	}
	return result == 1, nil
}

func openRateLimitRedis(rawURL, namespace string) (*redis.Client, error) {
	u, err := url.Parse(rawURL)
	if err != nil || (u.Scheme != "redis" && u.Scheme != "rediss") || u.Hostname() == "" || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" {
		return nil, errors.New("JAM_RATE_LIMIT_REDIS_URL must be a Redis connection URL without query parameters or fragments")
	}
	if !rateLimitNamespace.MatchString(namespace) {
		return nil, errors.New("JAM_RATE_LIMIT_NAMESPACE must contain 1 to 48 letters, digits, underscores or hyphens")
	}
	opts, err := redis.ParseURL(rawURL)
	if err != nil {
		return nil, errors.New("JAM_RATE_LIMIT_REDIS_URL could not be parsed")
	}
	if opts.TLSConfig != nil {
		opts.TLSConfig.MinVersion = tls.VersionTLS12
	}
	// A timed-out increment might already have been applied.
	opts.MaxRetries = -1
	opts.DialerRetries = 1
	opts.Protocol = 2
	opts.ContextTimeoutEnabled = true
	opts.DialTimeout = sharedRateLimitTimeout
	opts.ReadTimeout = sharedRateLimitTimeout
	opts.WriteTimeout = sharedRateLimitTimeout
	opts.PoolTimeout = sharedRateLimitTimeout
	opts.PoolSize = 16
	opts.MaxActiveConns = 16
	opts.PipelinePoolSize = -1
	opts.DisableIdentity = true
	return redis.NewClient(opts), nil
}
