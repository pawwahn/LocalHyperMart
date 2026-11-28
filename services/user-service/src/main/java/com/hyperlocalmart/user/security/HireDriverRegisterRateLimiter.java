package com.hyperlocalmart.user.security;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class HireDriverRegisterRateLimiter {

    private static final int MAX_ATTEMPTS = 5;
    private static final Duration WINDOW = Duration.ofHours(1);

    private final Map<String, Deque<Instant>> attempts = new ConcurrentHashMap<>();

    public void check(String phone) {
        if (phone == null || phone.isBlank()) {
            return;
        }
        String key = phone.trim();
        Instant cutoff = Instant.now().minus(WINDOW);
        Deque<Instant> queue = attempts.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (queue) {
            while (!queue.isEmpty() && queue.peekFirst().isBefore(cutoff)) {
                queue.removeFirst();
            }
            if (queue.size() >= MAX_ATTEMPTS) {
                throw new BusinessException(
                        ErrorCode.RATE_LIMITED,
                        "Too many registration attempts. Try again later.");
            }
            queue.addLast(Instant.now());
        }
    }
}