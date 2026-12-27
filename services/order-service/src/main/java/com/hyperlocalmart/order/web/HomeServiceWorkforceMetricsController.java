package com.hyperlocalmart.order.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.order.dto.homeservice.HomeServiceWorkforceMetricsResponse;
import com.hyperlocalmart.order.security.AuthUserPrincipal;
import com.hyperlocalmart.order.service.HomeServiceWorkforceMetricsService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/orders/admin/home-services")
@RequiredArgsConstructor
public class HomeServiceWorkforceMetricsController {

    private final HomeServiceWorkforceMetricsService metricsService;

    @GetMapping("/workforce-metrics")
    public ResponseEntity<ApiResponse<HomeServiceWorkforceMetricsResponse>> workforceMetrics(
            @AuthenticationPrincipal AuthUserPrincipal principal,
            @RequestParam UUID townId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            HttpServletRequest httpRequest) {
        UUID actorId = principal == null ? null : principal.getUserId();
        List<String> roles = principal == null ? List.of() : principal.getRoles();
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, metricsService.metrics(actorId, roles, townId, from, to)));
    }
}