package com.hyperlocalmart.order.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.order.dto.driverhire.DriverHireDriverStatsResponse;
import com.hyperlocalmart.order.dto.driverhire.DriverHireFulfillmentMetricsResponse;
import com.hyperlocalmart.order.security.AuthUserPrincipal;
import com.hyperlocalmart.order.service.DriverHireDriverStatsService;
import com.hyperlocalmart.order.service.DriverHireFulfillmentMetricsService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/orders/admin/driver-hire")
@RequiredArgsConstructor
public class DriverHireFulfillmentMetricsController {

    private final DriverHireFulfillmentMetricsService metricsService;
    private final DriverHireDriverStatsService driverStatsService;

    @GetMapping("/drivers/{driverUserId}/activity-stats")
    public ResponseEntity<ApiResponse<DriverHireDriverStatsResponse>> driverActivityStats(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @PathVariable UUID driverUserId,
            HttpServletRequest httpRequest) {
        List<String> roles = principal == null ? List.of() : principal.getRoles();
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, driverStatsService.statsForPlatformStaff(roles, driverUserId)));
    }

    @GetMapping("/fulfillment-metrics")
    public ResponseEntity<ApiResponse<DriverHireFulfillmentMetricsResponse>> fulfillmentMetrics(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam UUID townId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            HttpServletRequest httpRequest) {
        List<String> roles = principal == null ? List.of() : principal.getRoles();
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, metricsService.metrics(roles, townId, from, to)));
    }
}