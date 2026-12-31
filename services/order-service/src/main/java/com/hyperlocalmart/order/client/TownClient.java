package com.hyperlocalmart.order.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.order.config.RestClientFactory;
import com.hyperlocalmart.order.config.TownServiceProperties;
import com.hyperlocalmart.order.scratch.ScratchServiceKind;
import lombok.RequiredArgsConstructor;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class TownClient {

    private final RestClientFactory restClients;
    private final TownServiceProperties townServiceProperties;

    public TownSummary getTownSummary(UUID townId) {
        RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
        ApiResponse<TownSummary> response = client.get()
                .uri("/api/v1/internal/towns/{townId}/summary", townId)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<TownSummary>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Town service returned empty summary");
        }
        return response.getData();
    }

    /** Town delivery + buyer platform fee. Nulls mean “use caller fallback”. */
    public CheckoutFees resolveTownCheckoutFees(UUID townId, BigDecimal orderValue) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            String uri = orderValue == null
                    ? "/api/v1/internal/towns/{townId}/delivery-fee"
                    : "/api/v1/internal/towns/{townId}/delivery-fee?orderValue={orderValue}";
            ApiResponse<Map<String, Object>> response = (orderValue == null
                    ? client.get().uri(uri, townId)
                    : client.get().uri(uri, townId, orderValue))
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return new CheckoutFees(null, BigDecimal.ZERO);
            }
            Map<String, Object> data = response.getData();
            BigDecimal platformFee = money(data.get("platformFee"));
            return new CheckoutFees(
                    money(data.get("deliveryFee")),
                    platformFee == null ? BigDecimal.ZERO : platformFee.max(BigDecimal.ZERO));
        } catch (Exception ex) {
            return new CheckoutFees(null, BigDecimal.ZERO);
        }
    }

    /** Resolve town delivery fee (DEFAULT/platform or SLAB). Falls back to null on failure. */
    public BigDecimal resolveTownDeliveryFee(UUID townId, BigDecimal orderValue) {
        return resolveTownCheckoutFees(townId, orderValue).deliveryFee();
    }

    /** Platform-wide delivery fee (independent of town). Falls back to null on failure. */
    public BigDecimal getPlatformDeliveryFee() {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/platform/delivery-fee")
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return null;
            }
            return money(response.getData().get("deliveryFee"));
        } catch (Exception ex) {
            return null;
        }
    }

    public BuyerCancelPolicy getBuyerCancelPolicy(UUID townId) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/buyer-cancel-policy", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return BuyerCancelPolicy.defaults();
            }
            Map<String, Object> data = response.getData();
            boolean cancelOrder = !Boolean.FALSE.equals(data.get("cancelOrderEnabled"))
                    && !"false".equalsIgnoreCase(String.valueOf(data.get("cancelOrderEnabled")));
            boolean cancelItems = !Boolean.FALSE.equals(data.get("cancelItemsEnabled"))
                    && !"false".equalsIgnoreCase(String.valueOf(data.get("cancelItemsEnabled")));
            return new BuyerCancelPolicy(cancelOrder, cancelItems);
        } catch (Exception ex) {
            return BuyerCancelPolicy.defaults();
        }
    }

    public PaymentSettings getPaymentSettings(UUID townId) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/operational-config", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return PaymentSettings.defaults();
            }
            Map<String, Object> data = response.getData();
            boolean codEnabled = !Boolean.FALSE.equals(data.get("codEnabled"))
                    && !"false".equalsIgnoreCase(String.valueOf(data.get("codEnabled")));
            boolean upiEnabled = !Boolean.FALSE.equals(data.get("upiEnabled"))
                    && !"false".equalsIgnoreCase(String.valueOf(data.get("upiEnabled")));
            BigDecimal codCharge = money(data.get("codCharge"));
            if (codCharge == null || codCharge.compareTo(BigDecimal.ZERO) < 0) {
                codCharge = BigDecimal.ZERO;
            }
            return new PaymentSettings(codEnabled, upiEnabled, codCharge);
        } catch (Exception ex) {
            return PaymentSettings.defaults();
        }
    }

    public BeautyBookingSettings getBeautyBookingSettings(UUID townId) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/operational-config", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return BeautyBookingSettings.defaults();
            }
            Map<String, Object> data = response.getData();
            BigDecimal minPrepay = money(data.get("beautyMinPrepayAmount"));
            BigDecimal parlourFee = money(data.get("beautyParlourPaymentFee"));
            if (minPrepay == null || minPrepay.compareTo(BigDecimal.ZERO) < 0) {
                minPrepay = BigDecimal.ZERO;
            }
            if (parlourFee == null || parlourFee.compareTo(BigDecimal.ZERO) < 0) {
                parlourFee = BigDecimal.ZERO;
            }
            return new BeautyBookingSettings(minPrepay, parlourFee);
        } catch (Exception ex) {
            return BeautyBookingSettings.defaults();
        }
    }

    public ScratchSettings getScratchSettings(UUID townId) {
        return getScratchSettings(townId, ScratchServiceKind.GROCERY.name());
    }

    public ScratchSettings getScratchSettings(UUID townId, String serviceKind) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/operational-config", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return ScratchSettings.disabled();
            }
            Map<String, Object> data = response.getData();
            String kind = ScratchServiceKind.parse(serviceKind).name();
            Object byServiceRaw = data.get("scratchByService");
            if (byServiceRaw instanceof Map<?, ?> byService) {
                Object row = byService.get(kind);
                if (row instanceof Map<?, ?> rule) {
                    ScratchSettings parsed = scratchFromRuleMap(rule);
                    if (parsed != null) {
                        return parsed;
                    }
                }
            }
            if (ScratchServiceKind.GROCERY.name().equals(kind)) {
                boolean enabled = Boolean.TRUE.equals(data.get("scratchCardEnabled"))
                        || "true".equalsIgnoreCase(String.valueOf(data.get("scratchCardEnabled")));
                BigDecimal min = money(data.get("scratchRewardMin"));
                BigDecimal max = money(data.get("scratchRewardMax"));
                BigDecimal threshold = money(data.get("scratchMinGoodsAmount"));
                if (!enabled || min == null || max == null || threshold == null || max.compareTo(min) < 0) {
                    return ScratchSettings.disabled();
                }
                return new ScratchSettings(true, min, max, threshold, "BOTH", false, false, null, null, null);
            }
            return ScratchSettings.disabled();
        } catch (Exception ex) {
            return ScratchSettings.disabled();
        }
    }

    private static ScratchSettings scratchFromRuleMap(Map<?, ?> rule) {
        boolean enabled = Boolean.TRUE.equals(rule.get("enabled"))
                || "true".equalsIgnoreCase(String.valueOf(rule.get("enabled")));
        BigDecimal min = money(rule.get("rewardMin"));
        BigDecimal max = money(rule.get("rewardMax"));
        BigDecimal threshold = money(rule.get("minOrderAmount"));
        if (!enabled || min == null || max == null || threshold == null || max.compareTo(min) < 0) {
            return ScratchSettings.disabled();
        }
        String prepay = rule.get("prepayModeFilter") == null
                ? "BOTH"
                : String.valueOf(rule.get("prepayModeFilter")).trim().toUpperCase();
        boolean issueAfterRating = Boolean.TRUE.equals(rule.get("issueAfterRating"))
                || "true".equalsIgnoreCase(String.valueOf(rule.get("issueAfterRating")));
        boolean partialEnabled = readJsonBool(rule.get("partialPrepayEnabled"), false);
        BigDecimal partialMin = money(rule.get("partialRewardMin"));
        BigDecimal partialMax = money(rule.get("partialRewardMax"));
        BigDecimal partialThreshold = money(rule.get("partialMinPrepayAmount"));
        if (partialEnabled && (partialMin == null || partialMax == null || partialThreshold == null
                || partialMax.compareTo(partialMin) < 0)) {
            partialEnabled = false;
        }
        return new ScratchSettings(
                true,
                min,
                max,
                threshold,
                prepay,
                issueAfterRating,
                partialEnabled,
                partialMin,
                partialMax,
                partialThreshold);
    }

    private static boolean readJsonBool(Object raw, boolean fallback) {
        if (raw instanceof Boolean b) {
            return b;
        }
        if (raw instanceof Number n) {
            return n.intValue() != 0;
        }
        if (raw == null) {
            return fallback;
        }
        String text = String.valueOf(raw).trim();
        if ("true".equalsIgnoreCase(text) || "1".equals(text)) {
            return true;
        }
        if ("false".equalsIgnoreCase(text) || "0".equals(text)) {
            return false;
        }
        return fallback;
    }

    private static BigDecimal money(Object raw) {
        if (raw instanceof Number n) {
            return BigDecimal.valueOf(n.doubleValue()).setScale(2, java.math.RoundingMode.HALF_UP);
        }
        if (raw instanceof String s && !s.isBlank()) {
            return new BigDecimal(s.trim()).setScale(2, java.math.RoundingMode.HALF_UP);
        }
        return null;
    }

    /** Whether hub admins may see buyer ratings of delivery agents. Defaults to true if town-service is unreachable. */
    public boolean hubAdminCanSeeAgentRatings() {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/platform/settings-flags")
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return true;
            }
            Object raw = response.getData().get("hubAdminCanSeeAgentRatings");
            if (raw instanceof Boolean b) {
                return b;
            }
            if (raw == null) {
                return true;
            }
            return !"false".equalsIgnoreCase(String.valueOf(raw).trim());
        } catch (Exception ex) {
            return true;
        }
    }

    public void appendAdminAudit(
            String screenKey, String action, String summary, UUID actorId, UUID townId, UUID entityId) {
        try {
            Map<String, Object> body = new java.util.LinkedHashMap<>();
            body.put("screenKey", screenKey);
            body.put("action", action);
            body.put("changeSummary", summary);
            body.put("actorUserId", actorId);
            body.put("actorRole", "SUPER_ADMIN");
            if (townId != null) body.put("townId", townId);
            if (entityId != null) body.put("entityId", entityId);
            restClients.forBaseUrl(townServiceProperties.getBaseUrl())
                    .post()
                    .uri("/api/v1/internal/admin-audit")
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
        } catch (Exception ignored) {
        }
    }

    /** False when the town has laundry off, or when town-service cannot be read. */
    public boolean isLaundryEnabled(UUID townId) {
        return shopFlag(townId, "laundryEnabled");
    }

    /** False when makeup & beauty is off for the town, or when town-service cannot be read. */
    public boolean isBeautyEnabled(UUID townId) {
        return shopFlag(townId, "beautyEnabled");
    }

    public boolean isDriverHireEnabled(UUID townId) {
        return shopFlag(townId, "driverHireEnabled");
    }

    public boolean isHomeServicesEnabled(UUID townId) {
        return getHomeServicesSettings(townId).enabled();
    }

    public HomeServicesSettings getHomeServicesSettings(UUID townId) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/towns/{townId}/shop-settings", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                throw new BusinessException(ErrorCode.INTERNAL_ERROR,
                        "Could not check home services for this town. Try again.");
            }
            Map<String, Object> data = response.getData();
            boolean enabled = Boolean.TRUE.equals(data.get("homeServicesEnabled"))
                    || "true".equalsIgnoreCase(String.valueOf(data.get("homeServicesEnabled")));
            boolean codEnabled = !Boolean.FALSE.equals(data.get("homeServicesCodEnabled"))
                    && !"false".equalsIgnoreCase(String.valueOf(data.get("homeServicesCodEnabled")));
            boolean upiEnabled = !Boolean.FALSE.equals(data.get("homeServicesUpiEnabled"))
                    && !"false".equalsIgnoreCase(String.valueOf(data.get("homeServicesUpiEnabled")));
            BigDecimal platformFeeFlat = money(data.get("homeServicesPlatformFeeFlat"));
            BigDecimal bookingFeeFlat = money(data.get("homeServicesBookingFeeFlat"));
            BigDecimal codSurcharge = money(data.get("homeServicesCodSurchargeAmount"));
            BigDecimal labourCommission = money(data.get("homeServicesLabourCommissionPercent"));
            BigDecimal instaBuyerCommission = money(data.get("instaAssistBuyerCommissionPercent"));
            BigDecimal instaHelperCommission = money(data.get("instaAssistLabourCommissionPercent"));
            int inviteRingMinutes = 2;
            Object ringRaw = data.get("inviteRingMinutes");
            if (ringRaw instanceof Number n) {
                inviteRingMinutes = n.intValue();
            } else if (ringRaw != null) {
                try {
                    inviteRingMinutes = Integer.parseInt(String.valueOf(ringRaw).trim());
                } catch (NumberFormatException ignored) {
                    inviteRingMinutes = 2;
                }
            }
            if (inviteRingMinutes < 1) {
                inviteRingMinutes = 1;
            }
            if (inviteRingMinutes > 60) {
                inviteRingMinutes = 60;
            }
            boolean freeCancel = !Boolean.FALSE.equals(data.get("servicesFreeCancelBeforeTravel"))
                    && !"false".equalsIgnoreCase(String.valueOf(data.get("servicesFreeCancelBeforeTravel")));
            if (platformFeeFlat == null || platformFeeFlat.compareTo(BigDecimal.ZERO) < 0) {
                platformFeeFlat = BigDecimal.ZERO;
            }
            if (bookingFeeFlat == null || bookingFeeFlat.compareTo(BigDecimal.ZERO) < 0) {
                bookingFeeFlat = BigDecimal.ZERO;
            }
            if (codSurcharge == null || codSurcharge.compareTo(BigDecimal.ZERO) < 0) {
                codSurcharge = BigDecimal.ZERO;
            }
            if (labourCommission == null || labourCommission.compareTo(BigDecimal.ZERO) < 0) {
                labourCommission = new BigDecimal("15.00");
            }
            if (instaBuyerCommission == null || instaBuyerCommission.compareTo(BigDecimal.ZERO) < 0) {
                instaBuyerCommission = BigDecimal.ZERO;
            }
            if (instaHelperCommission == null || instaHelperCommission.compareTo(BigDecimal.ZERO) < 0) {
                instaHelperCommission = new BigDecimal("15.00");
            }
            return new HomeServicesSettings(
                    enabled,
                    codEnabled,
                    upiEnabled,
                    platformFeeFlat,
                    bookingFeeFlat,
                    codSurcharge,
                    freeCancel,
                    labourCommission,
                    instaBuyerCommission,
                    instaHelperCommission,
                    inviteRingMinutes);
        } catch (BusinessException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR,
                    "Could not check home services for this town. Try again.");
        }
    }

    public Map<String, Object> getHomeServicesCatalog(UUID townId) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/home-services/catalog", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                throw new BusinessException(ErrorCode.INTERNAL_ERROR,
                        "Could not load home service prices for this town. Try again.");
            }
            return response.getData();
        } catch (BusinessException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR,
                    "Could not load home service prices for this town. Try again.");
        }
    }

    public DriverHireSearchRadius driverHireSearchRadius(UUID townId) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<DriverHireSearchRadiusVm> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/driver-hire-search-radius", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<DriverHireSearchRadiusVm>>() {});
            if (response != null && response.getData() != null) {
                DriverHireSearchRadiusVm data = response.getData();
                BigDecimal ring = data.ringKm();
                BigDecimal max = data.maxRadiusKm();
                return new DriverHireSearchRadius(
                        ring == null ? new BigDecimal("5") : ring,
                        max == null ? new BigDecimal("50") : max);
            }
        } catch (Exception ignored) {
        }
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/towns/{townId}/shop-settings", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response != null && response.getData() != null) {
                Map<String, Object> data = response.getData();
                BigDecimal ring = money(data.get("driverHireSearchRingKm"));
                BigDecimal max = money(data.get("driverHireSearchMaxRadiusKm"));
                return new DriverHireSearchRadius(
                        ring == null ? new BigDecimal("5") : ring,
                        max == null ? new BigDecimal("50") : max);
            }
        } catch (Exception ignored) {
        }
        return new DriverHireSearchRadius(new BigDecimal("5"), new BigDecimal("50"));
    }

    public TownGeoPoint townGeoPoint(UUID townId) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<TownGeoPointVm> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/geo-point", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<TownGeoPointVm>>() {});
            if (response == null || response.getData() == null) {
                return null;
            }
            TownGeoPointVm data = response.getData();
            return new TownGeoPoint(data.displayName(), data.latitude(), data.longitude());
        } catch (Exception ex) {
            return null;
        }
    }

    public List<TownDriverHireGeoRow> driverHireGeoIndex() {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<List<TownDriverHireGeoRowVm>> response = client.get()
                    .uri("/api/v1/internal/towns/driver-hire-geo-index")
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<List<TownDriverHireGeoRowVm>>>() {});
            if (response == null || response.getData() == null) {
                return List.of();
            }
            List<TownDriverHireGeoRow> rows = new ArrayList<>();
            for (TownDriverHireGeoRowVm data : response.getData()) {
                if (data.townId() == null) {
                    continue;
                }
                rows.add(new TownDriverHireGeoRow(
                        data.townId(),
                        data.displayName(),
                        data.latitude(),
                        data.longitude(),
                        data.driverHireEnabled()));
            }
            return rows;
        } catch (Exception ex) {
            return List.of();
        }
    }

    public BigDecimal driverHirePerRidePlatformFee() {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/platform/driver-hire")
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return BigDecimal.ZERO;
            }
            BigDecimal fee = money(response.getData().get("perRidePlatformFee"));
            return fee == null ? BigDecimal.ZERO : fee.max(BigDecimal.ZERO);
        } catch (Exception ex) {
            return BigDecimal.ZERO;
        }
    }

    public BigDecimal driverHireBookingFee(UUID townId) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/towns/{townId}/shop-settings", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return BigDecimal.ZERO;
            }
            BigDecimal fee = money(response.getData().get("driverHireBookingFee"));
            return fee == null ? BigDecimal.ZERO : fee.max(BigDecimal.ZERO);
        } catch (Exception ex) {
            return BigDecimal.ZERO;
        }
    }

    public record DriverHireDutyPolicy(
            java.math.BigDecimal securityDepositAmount,
            java.math.BigDecimal noShowPenaltyAmount,
            int noShowGraceMinutes,
            int dutyReminderMinutesBefore) {}

    public DriverHireDutyPolicy resolveDriverHireDutyPolicy(UUID townId) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/driver-hire-duty-policy", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return defaultDutyPolicy();
            }
            Map<String, Object> data = response.getData();
            return new DriverHireDutyPolicy(
                    money(data.get("securityDepositAmount")),
                    money(data.get("noShowPenaltyAmount")),
                    intVal(data.get("noShowGraceMinutes"), 90),
                    intVal(data.get("dutyReminderMinutesBefore"), 60));
        } catch (Exception ex) {
            return defaultDutyPolicy();
        }
    }

    private static DriverHireDutyPolicy defaultDutyPolicy() {
        return new DriverHireDutyPolicy(
                new java.math.BigDecimal("1000"),
                new java.math.BigDecimal("500"),
                90,
                60);
    }

    public record DriverHireRoutePolicy(java.math.BigDecimal routeAvgSpeedKmh, java.math.BigDecimal routeFeasibilityBufferHours) {}

    public DriverHireRoutePolicy resolveDriverHireRoutePolicy(UUID townId) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/driver-hire-route-policy", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return defaultRoutePolicy();
            }
            Map<String, Object> data = response.getData();
            java.math.BigDecimal speed = money(data.get("routeAvgSpeedKmh"));
            java.math.BigDecimal buffer = money(data.get("routeFeasibilityBufferHours"));
            if (speed == null || speed.compareTo(java.math.BigDecimal.ZERO) <= 0) {
                speed = new java.math.BigDecimal("65");
            }
            if (buffer == null || buffer.compareTo(java.math.BigDecimal.ZERO) < 0) {
                buffer = new java.math.BigDecimal("3");
            }
            return new DriverHireRoutePolicy(speed, buffer);
        } catch (Exception ex) {
            return defaultRoutePolicy();
        }
    }

    private static DriverHireRoutePolicy defaultRoutePolicy() {
        return new DriverHireRoutePolicy(new java.math.BigDecimal("65"), new java.math.BigDecimal("3"));
    }

    private static int intVal(Object raw, int fallback) {
        if (raw instanceof Number n) {
            return n.intValue();
        }
        try {
            return Integer.parseInt(String.valueOf(raw).trim());
        } catch (Exception ex) {
            return fallback;
        }
    }

    /** Trip platform fee billed to the driver after OTP trip start; town overrides platform default. */
    public BigDecimal driverHireDriverBookingFee(UUID townId) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/towns/{townId}/shop-settings", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response != null && response.getData() != null) {
                BigDecimal townFee = money(response.getData().get("driverHireDriverBookingFee"));
                if (townFee != null && townFee.compareTo(BigDecimal.ZERO) > 0) {
                    return townFee.max(BigDecimal.ZERO);
                }
            }
        } catch (Exception ex) {
            // fall through to platform default
        }
        return driverHirePerRidePlatformFee();
    }

    /** True only when the town operational config has diagnostics on. */
    public boolean isDiagnosticsEnabled(UUID townId) {
        return getDiagnosticsSettings(townId).enabled();
    }

    public DiagnosticsSettings getDiagnosticsSettings(UUID townId) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/operational-config", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                throw new BusinessException(ErrorCode.INTERNAL_ERROR,
                        "Could not check diagnostics for this town. Try again.");
            }
            Map<String, Object> data = response.getData();
            boolean enabled = !Boolean.FALSE.equals(data.get("diagnosticsEnabled"))
                    && !"false".equalsIgnoreCase(String.valueOf(data.get("diagnosticsEnabled")));
            boolean codEnabled = !Boolean.FALSE.equals(data.get("diagnosticsCodEnabled"))
                    && !"false".equalsIgnoreCase(String.valueOf(data.get("diagnosticsCodEnabled")));
            BigDecimal platformFeeFlat = money(data.get("diagnosticsPlatformFeeFlat"));
            BigDecimal codSurcharge = money(data.get("diagnosticsCodSurchargeAmount"));
            if (platformFeeFlat == null || platformFeeFlat.compareTo(BigDecimal.ZERO) < 0) {
                platformFeeFlat = BigDecimal.ZERO;
            }
            if (codSurcharge == null || codSurcharge.compareTo(BigDecimal.ZERO) < 0) {
                codSurcharge = BigDecimal.ZERO;
            }
            return new DiagnosticsSettings(enabled, platformFeeFlat, codEnabled, codSurcharge);
        } catch (BusinessException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR,
                    "Could not check diagnostics for this town. Try again.");
        }
    }

    private boolean shopFlag(UUID townId, String key) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/towns/{townId}/shop-settings", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return false;
            }
            Object flag = response.getData().get(key);
            return Boolean.TRUE.equals(flag) || "true".equalsIgnoreCase(String.valueOf(flag));
        } catch (Exception ex) {
            return false;
        }
    }

    public VendorAgentDeliverySettings getVendorAgentDeliverySettings(UUID townId) {
        return getVendorAgentDeliverySettings(townId, null);
    }

    public VendorAgentDeliverySettings getVendorAgentDeliverySettings(UUID townId, java.time.Instant asOf) {
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri(uriBuilder -> {
                        var b = uriBuilder.path("/api/v1/internal/towns/{townId}/vendor-agent-delivery-config");
                        if (asOf != null) {
                            b = b.queryParam("asOf", asOf.toString());
                        }
                        return b.build(townId);
                    })
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return VendorAgentDeliverySettings.disabled();
            }
            Map<String, Object> data = response.getData();
            return new VendorAgentDeliverySettings(
                    Boolean.TRUE.equals(data.get("enabled")),
                    money(data.get("vendorAgentPayoutAmount")),
                    money(data.get("hubPayoutAmount")));
        } catch (Exception ex) {
            return VendorAgentDeliverySettings.disabled();
        }
    }

    public record TownSummary(String townCode, String stateCode, String displayName, List<String> pincodes) {
        @com.fasterxml.jackson.annotation.JsonIgnore
        public TownSummary(String townCode, String stateCode, String displayName) {
            this(townCode, stateCode, displayName, List.of());
        }
    }

    public record VendorAgentDeliverySettings(
            boolean enabled, BigDecimal vendorAgentPayoutAmount, BigDecimal hubPayoutAmount) {
        static VendorAgentDeliverySettings disabled() {
            return new VendorAgentDeliverySettings(false, BigDecimal.ZERO, BigDecimal.ZERO);
        }
    }

    public record CheckoutFees(BigDecimal deliveryFee, BigDecimal platformFee) {
    }

    public record BeautyBookingSettings(BigDecimal beautyMinPrepayAmount, BigDecimal beautyParlourPaymentFee) {
        static BeautyBookingSettings defaults() {
            return new BeautyBookingSettings(BigDecimal.ZERO.setScale(2, java.math.RoundingMode.HALF_UP),
                    BigDecimal.ZERO.setScale(2, java.math.RoundingMode.HALF_UP));
        }
    }

    public record PaymentSettings(boolean codEnabled, boolean upiEnabled, BigDecimal codCharge) {
        static PaymentSettings defaults() {
            return new PaymentSettings(true, true, BigDecimal.ZERO);
        }
    }

    public record ScratchSettings(
            boolean enabled,
            BigDecimal rewardMin,
            BigDecimal rewardMax,
            BigDecimal minGoodsAmount,
            String prepayModeFilter,
            boolean issueAfterRating,
            boolean partialPrepayEnabled,
            BigDecimal partialRewardMin,
            BigDecimal partialRewardMax,
            BigDecimal partialMinPrepayAmount) {
        static ScratchSettings disabled() {
            return new ScratchSettings(false, null, null, null, "BOTH", false, false, null, null, null);
        }
    }

    public record BuyerCancelPolicy(boolean cancelOrderEnabled, boolean cancelItemsEnabled) {
        static BuyerCancelPolicy defaults() {
            return new BuyerCancelPolicy(true, true);
        }
    }

    public record DiagnosticsSettings(
            boolean enabled,
            BigDecimal platformFeeFlat,
            boolean codEnabled,
            BigDecimal codSurchargeAmount) {
        static DiagnosticsSettings defaults() {
            return new DiagnosticsSettings(
                    false,
                    BigDecimal.ZERO.setScale(2, java.math.RoundingMode.HALF_UP),
                    false,
                    BigDecimal.ZERO.setScale(2, java.math.RoundingMode.HALF_UP));
        }
    }

    public record HomeServicesSettings(
            boolean enabled,
            boolean codEnabled,
            boolean upiEnabled,
            BigDecimal platformFeeFlat,
            BigDecimal bookingFeeFlat,
            BigDecimal codSurchargeAmount,
            boolean freeCancelBeforeTravel,
            BigDecimal labourCommissionPercent,
            BigDecimal instaAssistBuyerCommissionPercent,
            BigDecimal instaAssistLabourCommissionPercent,
            int inviteRingMinutes) {
        static HomeServicesSettings defaults() {
            return new HomeServicesSettings(
                    false,
                    true,
                    true,
                    BigDecimal.ZERO.setScale(2, java.math.RoundingMode.HALF_UP),
                    BigDecimal.ZERO.setScale(2, java.math.RoundingMode.HALF_UP),
                    BigDecimal.ZERO.setScale(2, java.math.RoundingMode.HALF_UP),
                    true,
                    new BigDecimal("15.00"),
                    BigDecimal.ZERO.setScale(2, java.math.RoundingMode.HALF_UP),
                    new BigDecimal("15.00"),
                    2);
        }
    }

    public record DriverHireSearchRadiusVm(BigDecimal ringKm, BigDecimal maxRadiusKm) {}

    public record TownGeoPointVm(String displayName, BigDecimal latitude, BigDecimal longitude) {}

    public record TownDriverHireGeoRowVm(
            UUID townId,
            String displayName,
            BigDecimal latitude,
            BigDecimal longitude,
            boolean driverHireEnabled) {}

    public record DriverHireSearchRadius(BigDecimal ringKm, BigDecimal maxRadiusKm) {}

    public record TownGeoPoint(String displayName, BigDecimal latitude, BigDecimal longitude) {}

    public record TownDriverHireGeoRow(
            UUID townId,
            String displayName,
            BigDecimal latitude,
            BigDecimal longitude,
            boolean driverHireEnabled) {}

    public boolean isHubTechnicianRosterEnabled(UUID townId) {
        if (townId == null) {
            return false;
        }
        try {
            RestClient client = restClients.forBaseUrl(townServiceProperties.getBaseUrl());
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/operational-config", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return false;
            }
            Object raw = response.getData().get("hubTechnicianRosterEnabled");
            return Boolean.TRUE.equals(raw) || "true".equalsIgnoreCase(String.valueOf(raw));
        } catch (Exception ex) {
            return false;
        }
    }
}
