package com.hyperlocalmart.town.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.town.dto.request.CreateTownRequest;
import com.hyperlocalmart.town.dto.request.PatchTownDriverHireRequest;
import com.hyperlocalmart.town.dto.request.PatchTownFeatureFlagsRequest;
import com.hyperlocalmart.town.dto.request.UpdateTownConfigRequest;
import com.hyperlocalmart.town.dto.request.UpdateTownCoverageRequest;
import com.hyperlocalmart.town.dto.request.UpdateTownNameRequest;
import com.hyperlocalmart.town.dto.request.UpdateTownStatusRequest;
import com.hyperlocalmart.town.dto.response.MembershipConfigResponse;
import com.hyperlocalmart.town.dto.response.ReferralConfigResponse;
import com.hyperlocalmart.town.dto.response.MembershipPackRevisionResponse;
import com.hyperlocalmart.town.dto.response.DriverHireSearchRadiusResponse;
import com.hyperlocalmart.town.dto.response.TownDetailResponse;
import com.hyperlocalmart.town.dto.response.TownDriverHireGeoRowResponse;
import com.hyperlocalmart.town.dto.response.TownGeoPointResponse;
import com.hyperlocalmart.town.dto.response.TownListResponse;
import com.hyperlocalmart.town.dto.response.TownOperationalConfigResponse;
import com.hyperlocalmart.town.dto.response.TownShopSettingsResponse;
import com.hyperlocalmart.town.dto.response.TownSummaryResponse;
import com.hyperlocalmart.town.entity.TownStatus;
import com.hyperlocalmart.town.service.PlatformDriverHireSettingsService;
import com.hyperlocalmart.town.service.PlatformHomeServicesSettingsService;
import com.hyperlocalmart.town.service.PlatformSettingsService;
import com.hyperlocalmart.town.service.TownConfigService;
import com.hyperlocalmart.town.service.TownDriverHireGeoService;
import com.hyperlocalmart.town.service.TownService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class TownController {

    private final TownService townService;
    private final TownConfigService townConfigService;
    private final PlatformSettingsService platformSettingsService;
    private final PlatformDriverHireSettingsService platformDriverHireSettingsService;
    private final PlatformHomeServicesSettingsService platformHomeServicesSettingsService;
    private final TownDriverHireGeoService townDriverHireGeoService;

    @GetMapping("/api/v1/towns")
    public ResponseEntity<ApiResponse<TownListResponse>> listTowns(
            @RequestParam(required = false) TownStatus status,
            @RequestParam(defaultValue = "false") boolean includeDisabled,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size,
            @RequestParam(required = false) List<UUID> ids,
            HttpServletRequest httpRequest) {
        boolean adminAll = includeDisabled && AdminAuth.isPlatformStaff(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                townService.listTowns(status, adminAll, q, page, size, ids)));
    }

    @GetMapping("/api/v1/towns/{townId}")
    public ResponseEntity<ApiResponse<TownDetailResponse>> getTown(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, townService.getTown(townId)));
    }

    @PostMapping("/api/v1/towns")
    public ResponseEntity<ApiResponse<TownDetailResponse>> createTown(
            @Valid @RequestBody CreateTownRequest request,
            HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformWrite(httpRequest);
        UUID actorId = AdminAuth.requireUserId(httpRequest);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponses.ok(httpRequest, townService.createTown(request, actorId)));
    }

    @PatchMapping("/api/v1/towns/{townId}/coverage")
    public ResponseEntity<ApiResponse<TownDetailResponse>> updateTownCoverage(
            @PathVariable UUID townId,
            @Valid @RequestBody UpdateTownCoverageRequest request,
            HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformWrite(httpRequest);
        UUID actorId = AdminAuth.requireUserId(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                townService.updateCoverage(townId, request, actorId)));
    }

    @PatchMapping("/api/v1/towns/{townId}/name")
    public ResponseEntity<ApiResponse<TownDetailResponse>> updateTownName(
            @PathVariable UUID townId,
            @Valid @RequestBody UpdateTownNameRequest request,
            HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformWrite(httpRequest);
        UUID actorId = AdminAuth.requireUserId(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                townService.updateName(townId, request, actorId)));
    }

    @PatchMapping("/api/v1/towns/{townId}/status")
    public ResponseEntity<ApiResponse<TownDetailResponse>> updateTownStatus(
            @PathVariable UUID townId,
            @Valid @RequestBody UpdateTownStatusRequest request,
            HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformWrite(httpRequest);
        UUID actorId = AdminAuth.requireUserId(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                townService.updateStatus(townId, request, actorId)));
    }

    @GetMapping("/api/v1/towns/{townId}/config")
    public ResponseEntity<ApiResponse<TownOperationalConfigResponse>> getTownConfig(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformStaff(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, townConfigService.getOperationalConfig(townId)));
    }

    @PutMapping("/api/v1/towns/{townId}/config")
    public ResponseEntity<ApiResponse<TownOperationalConfigResponse>> updateTownConfig(
            @PathVariable UUID townId,
            @RequestBody UpdateTownConfigRequest request,
            HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformWrite(httpRequest);
        UUID actorId = AdminAuth.requireUserId(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                townConfigService.updateOperationalConfig(townId, request, actorId)));
    }

    @PatchMapping("/api/v1/towns/{townId}/config/features")
    public ResponseEntity<ApiResponse<TownOperationalConfigResponse>> patchTownFeatureFlags(
            @PathVariable UUID townId,
            @RequestBody PatchTownFeatureFlagsRequest request,
            HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformWrite(httpRequest);
        UUID actorId = AdminAuth.requireUserId(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                townConfigService.patchFeatureFlags(townId, request, actorId)));
    }

  /** Driver hire buyer booking fee and driver subscription prices for this town. */
    @PatchMapping("/api/v1/towns/{townId}/config/driver-hire")
    public ResponseEntity<ApiResponse<TownOperationalConfigResponse>> patchTownDriverHire(
            @PathVariable UUID townId,
            @RequestBody PatchTownDriverHireRequest request,
            HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformWrite(httpRequest);
        UUID actorId = AdminAuth.requireUserId(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                townConfigService.patchDriverHirePricing(townId, request, actorId)));
    }

    /** Buyer cart: theme color + whether Best deals is on for this town. */
    @GetMapping("/api/v1/towns/{townId}/shop-settings")
    public ResponseEntity<ApiResponse<TownShopSettingsResponse>> getShopSettings(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, townConfigService.toShopSettings(townId)));
    }

    @GetMapping("/api/v1/towns/{townId}/delivery-fee")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getTownDeliveryFeePreview(
            @PathVariable UUID townId,
            @RequestParam(required = false) BigDecimal orderValue,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                townConfigService.resolveDeliveryFee(townId, orderValue)));
    }

    @GetMapping("/api/v1/platform/settings/public")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getPublicPlatformSettings(HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, platformSettingsService.getPublicSettings()));
    }

    @GetMapping("/api/v1/platform/settings")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getPlatformSettings(HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformStaff(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, platformSettingsService.getSettings()));
    }

    @PatchMapping("/api/v1/platform/settings")
    public ResponseEntity<ApiResponse<Map<String, Object>>> patchPlatformSettings(
            @RequestBody Map<String, Object> patch,
            HttpServletRequest httpRequest) {
        AdminAuth.requireSuperAdmin(httpRequest);
        UUID actorId = AdminAuth.requireUserId(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, platformSettingsService.patchSettings(patch, actorId)));
    }

    @GetMapping("/api/v1/platform/membership-pack-history")
    public ResponseEntity<ApiResponse<List<MembershipPackRevisionResponse>>> membershipPackHistory(
            HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformStaff(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, platformSettingsService.listPackRevisions()));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/exists")
    public ResponseEntity<ApiResponse<Map<String, Boolean>>> townExists(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        boolean exists = townService.existsAndEnabled(townId);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of("exists", exists, "acceptingOrders", exists)));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/operational-config")
    public ResponseEntity<ApiResponse<TownOperationalConfigResponse>> operationalConfig(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, townConfigService.getOperationalConfig(townId)));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/driver-hire-subscription")
    public ResponseEntity<ApiResponse<Map<String, Object>>> driverHireSubscription(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        var pricing = townConfigService.resolveDriverHireSubscriptionPricing(townId);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of(
                "monthlySubscriptionAmount", pricing.monthly(),
                "yearlySubscriptionAmount", pricing.yearly(),
                "subscriptionModeEnabled", townConfigService.resolveDriverHireSubscriptionModeEnabled(townId))));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/driver-hire-search-radius")
    public ResponseEntity<ApiResponse<DriverHireSearchRadiusResponse>> driverHireSearchRadius(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        var resolved = townConfigService.resolveDriverHireSearchRadius(townId);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, DriverHireSearchRadiusResponse.builder()
                .ringKm(resolved.ringKm())
                .maxRadiusKm(resolved.maxRadiusKm())
                .build()));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/geo-point")
    public ResponseEntity<ApiResponse<TownGeoPointResponse>> townGeoPoint(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, townDriverHireGeoService.geoPoint(townId)));
    }

    @GetMapping("/api/v1/internal/towns/driver-hire-geo-index")
    public ResponseEntity<ApiResponse<List<TownDriverHireGeoRowResponse>>> driverHireGeoIndex(
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, townDriverHireGeoService.driverHireGeoIndex()));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/buyer-cancel-policy")
    public ResponseEntity<ApiResponse<Map<String, Object>>> buyerCancelPolicy(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, townConfigService.buyerCancelPolicy(townId)));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/summary")
    public ResponseEntity<ApiResponse<TownSummaryResponse>> townSummary(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, townService.getTownSummary(townId)));
    }

    /** Resolve delivery fee for a town + order value (DEFAULT platform or SLAB). */
    @GetMapping("/api/v1/internal/towns/{townId}/delivery-fee")
    public ResponseEntity<ApiResponse<Map<String, Object>>> townDeliveryFee(
            @PathVariable UUID townId,
            @RequestParam(required = false) BigDecimal orderValue,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest,
                townConfigService.resolveDeliveryFee(townId, orderValue)));
    }

    /** Platform-wide delivery fee used when town mode is DEFAULT. */
    @GetMapping("/api/v1/internal/platform/delivery-fee")
    public ResponseEntity<ApiResponse<Map<String, Object>>> platformDeliveryFee(HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of(
                "deliveryFee", platformSettingsService.resolveDeliveryFee()
        )));
    }

    @GetMapping("/api/v1/internal/platform/membership-config")
    public ResponseEntity<ApiResponse<MembershipConfigResponse>> membershipConfig(HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, platformSettingsService.getMembershipConfig()));
    }

    @GetMapping("/api/v1/internal/platform/referral-config")
    public ResponseEntity<ApiResponse<ReferralConfigResponse>> referralConfig(HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, platformSettingsService.getReferralConfig()));
    }

    @GetMapping("/api/v1/internal/platform/tds-config")
    public ResponseEntity<ApiResponse<Map<String, Object>>> tdsConfig(HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of(
                "ratePercent", platformSettingsService.vendorTdsRatePercent(),
                "exemptUpto", platformSettingsService.vendorTdsExemptUpto()
        )));
    }

    @GetMapping("/api/v1/internal/platform/settings-flags")
    public ResponseEntity<ApiResponse<Map<String, Object>>> settingsFlags(HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of(
                "hubAdminCanSeeAgentRatings", platformSettingsService.hubAdminCanSeeAgentRatings(),
                "buyerWalletTopUpEnabled", platformSettingsService.buyerWalletTopUpEnabled()
        )));
    }

    @GetMapping("/api/v1/internal/platform/driver-hire")
    public ResponseEntity<ApiResponse<Map<String, Object>>> driverHirePlatform(HttpServletRequest httpRequest) {
        var settings = platformDriverHireSettingsService.get();
        Map<String, Object> body = new LinkedHashMap<>();
        if (settings == null) {
            body.put("monthlySubscriptionAmount", 0);
            body.put("yearlySubscriptionAmount", 0);
            body.put("perRidePlatformFee", 0);
            body.put("tripOtpSmsEnabled", false);
            body.put("searchRingKm", 5);
            body.put("searchMaxRadiusKm", 50);
            body.put("securityDepositAmount", 1000);
            body.put("noShowPenaltyAmount", 500);
            body.put("noShowGraceMinutes", 90);
            body.put("dutyReminderMinutesBefore", 60);
            body.put("routeAvgSpeedKmh", 65);
            body.put("routeFeasibilityBufferHours", 3);
            body.put("subscriptionModeEnabled", false);
        } else {
            body.put("monthlySubscriptionAmount", settings.getMonthlySubscriptionAmount());
            body.put("yearlySubscriptionAmount", settings.getYearlySubscriptionAmount());
            body.put("perRidePlatformFee", settings.getPerRidePlatformFee());
            body.put("tripOtpSmsEnabled", settings.isTripOtpSmsEnabled());
            body.put("searchRingKm", settings.getSearchRingKm());
            body.put("searchMaxRadiusKm", settings.getSearchMaxRadiusKm());
            body.put("securityDepositAmount", settings.getSecurityDepositAmount());
            body.put("noShowPenaltyAmount", settings.getNoShowPenaltyAmount());
            body.put("noShowGraceMinutes", settings.getNoShowGraceMinutes());
            body.put("dutyReminderMinutesBefore", settings.getDutyReminderMinutesBefore());
            body.put("routeAvgSpeedKmh", settings.getRouteAvgSpeedKmh());
            body.put("routeFeasibilityBufferHours", settings.getRouteFeasibilityBufferHours());
            body.put("acceptRechargePlans", settings.getAcceptRechargePlans());
            body.put("subscriptionModeEnabled", settings.isSubscriptionModeEnabled());
        }
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, body));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/driver-hire-accept-recharge-plans")
    public ResponseEntity<ApiResponse<java.util.List<com.hyperlocalmart.town.dto.DriverHireAcceptRechargePlan>>>
            driverHireAcceptRechargePlans(@PathVariable UUID townId, HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponses.ok(
                httpRequest, townConfigService.resolveDriverHireAcceptRechargePlans(townId)));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/driver-hire-route-policy")
    public ResponseEntity<ApiResponse<Map<String, Object>>> driverHireRoutePolicy(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        var policy = townConfigService.resolveDriverHireRoutePolicy(townId);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of(
                "routeAvgSpeedKmh", policy.routeAvgSpeedKmh(),
                "routeFeasibilityBufferHours", policy.routeFeasibilityBufferHours())));
    }

    @GetMapping("/api/v1/internal/towns/{townId}/driver-hire-duty-policy")
    public ResponseEntity<ApiResponse<Map<String, Object>>> driverHireDutyPolicy(
            @PathVariable UUID townId,
            HttpServletRequest httpRequest) {
        var policy = townConfigService.resolveDriverHireDutyPolicy(townId);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of(
                "securityDepositAmount", policy.securityDepositAmount(),
                "noShowPenaltyAmount", policy.noShowPenaltyAmount(),
                "noShowGraceMinutes", policy.noShowGraceMinutes(),
                "dutyReminderMinutesBefore", policy.dutyReminderMinutesBefore())));
    }

    @GetMapping("/api/v1/internal/platform/home-services")
    public ResponseEntity<ApiResponse<Map<String, Object>>> homeServicesPlatform(HttpServletRequest httpRequest) {
        var settings = platformHomeServicesSettingsService.get();
        if (settings == null) {
            return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of(
                    "hubTechnicianApprovalEnabled", false,
                    "inviteRingMinutes", 2)));
        }
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, Map.of(
                "hubTechnicianApprovalEnabled", settings.isHubTechnicianApprovalEnabled(),
                "inviteRingMinutes", Math.max(1, settings.getInviteRingMinutes()))));
    }
}
