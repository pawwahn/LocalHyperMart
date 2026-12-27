package com.hyperlocalmart.order.driverhire;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class DriverHireScheduleRiskTest {

    @Test
    void flagsTightRoundTrip() {
        Instant start = Instant.parse("2026-12-27T10:30:00Z");
        Instant end = Instant.parse("2026-12-27T12:30:00Z");
        var result = DriverHireScheduleRisk.evaluate(
                15.8249,
                80.3521,
                17.3850,
                78.4867,
                DriverHireTripType.ROUND_TRIP,
                start,
                end,
                65,
                3);
        assertThat(result.oneWayKm()).isGreaterThan(200);
        assertThat(result.scheduleRiskWarning()).isTrue();
        assertThat(result.scheduleRiskMessage()).contains("shorter");
    }
}