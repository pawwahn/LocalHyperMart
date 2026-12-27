package com.hyperlocalmart.order.job;

import com.hyperlocalmart.order.service.DriverHireDutyService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
public class DriverHireDutyJob {

    private final DriverHireDutyService dutyService;

    @Scheduled(fixedDelay = 60_000, initialDelay = 45_000)
    public void run() {
        try {
            dutyService.processDueDuties();
        } catch (Exception ex) {
            log.warn("Driver hire duty job failed: {}", ex.getMessage());
        }
    }
}