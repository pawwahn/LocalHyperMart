package com.hyperlocalmart.town.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.town.entity.PlatformDriverHireSettings;
import com.hyperlocalmart.town.service.PlatformDriverHireSettingsService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import com.hyperlocalmart.town.dto.DriverHireAcceptRechargePlan;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/driver-hire/settings")
@RequiredArgsConstructor
public class PlatformDriverHireController {

    private final PlatformDriverHireSettingsService settingsService;

    @GetMapping
    public ResponseEntity<ApiResponse<PlatformDriverHireSettings>> get(HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformStaff(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, settingsService.get()));
    }

    @PutMapping
    public ResponseEntity<ApiResponse<PlatformDriverHireSettings>> put(
            @RequestBody UpdateRequest request,
            HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformWrite(httpRequest);
        UUID actorId = AdminAuth.requireUserId(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest,
                settingsService.update(
                        request.getMonthlySubscriptionAmount(),
                        request.getYearlySubscriptionAmount(),
                        request.getPerRidePlatformFee(),
                        request.isTripOtpSmsEnabled(),
                        request.getSearchRingKm(),
                        request.getSearchMaxRadiusKm(),
                        request.getSecurityDepositAmount(),
                        request.getNoShowPenaltyAmount(),
                        request.getNoShowGraceMinutes(),
                        request.getDutyReminderMinutesBefore(),
                        request.getRouteAvgSpeedKmh(),
                        request.getRouteFeasibilityBufferHours(),
                        request.getAcceptRechargePlans(),
                        request.getSubscriptionModeEnabled(),
                        actorId)));
    }

    @Data
    public static class UpdateRequest {
        private BigDecimal monthlySubscriptionAmount;
        private BigDecimal yearlySubscriptionAmount;
        private BigDecimal perRidePlatformFee;
        private boolean tripOtpSmsEnabled;
        /** Default ring step (km). */
        private BigDecimal searchRingKm;
        /** Default max search distance (km). */
        private BigDecimal searchMaxRadiusKm;
        private BigDecimal securityDepositAmount;
        private BigDecimal noShowPenaltyAmount;
        private Integer noShowGraceMinutes;
        private Integer dutyReminderMinutesBefore;
        private BigDecimal routeAvgSpeedKmh;
        private BigDecimal routeFeasibilityBufferHours;
        private List<DriverHireAcceptRechargePlan> acceptRechargePlans;
        /** When true, monthly/yearly subscription is required to go online. */
        private Boolean subscriptionModeEnabled;
    }
}