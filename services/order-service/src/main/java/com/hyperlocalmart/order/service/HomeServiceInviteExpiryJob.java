package com.hyperlocalmart.order.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
public class HomeServiceInviteExpiryJob {

    private final HomeServiceAssignVisitService assignVisitService;

    @Scheduled(fixedDelay = 15_000)
    public void expireIgnoredInvites() {
        try {
            assignVisitService.expireIgnoredInvites();
        } catch (Exception ex) {
            log.warn("Home-service invite expiry failed: {}", ex.getMessage());
        }
    }
}
