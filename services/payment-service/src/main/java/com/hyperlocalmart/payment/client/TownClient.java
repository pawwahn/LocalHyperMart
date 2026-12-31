package com.hyperlocalmart.payment.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.payment.config.TownServiceProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class TownClient {

    private final RestClient.Builder restClientBuilder;
    private final TownServiceProperties townServiceProperties;
    private final ShortCallCache<DeliveryPayoutConfig> payoutConfigCache = new ShortCallCache<>();
    private final ShortCallCache<VendorAgentDeliveryConfig> vendorAgentConfigCache = new ShortCallCache<>();
    private final ShortCallCache<Boolean> townOpenCache = new ShortCallCache<>();

    public void beginReplay() {
        payoutConfigCache.begin();
        vendorAgentConfigCache.begin();
        townOpenCache.begin();
    }

    public void endReplay() {
        payoutConfigCache.end();
        vendorAgentConfigCache.end();
        townOpenCache.end();
    }

    /** False when the town is missing, disabled, or town-service cannot be reached. */
    public boolean acceptingOrders(UUID townId) {
        if (townId == null) {
            return false;
        }
        return townOpenCache.get(townId.toString(), () -> loadAcceptingOrders(townId));
    }

    private boolean loadAcceptingOrders(UUID townId) {
        try {
            RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/exists", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return false;
            }
            Object accepting = response.getData().get("acceptingOrders");
            if (accepting instanceof Boolean enabled) {
                return enabled;
            }
            Object exists = response.getData().get("exists");
            return exists instanceof Boolean enabled && enabled;
        } catch (Exception ex) {
            log.warn("Could not read town {} status: {}", townId, ex.getMessage());
            return false;
        }
    }

    public boolean buyerWalletTopUpEnabled() {
        try {
            RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/platform/settings-flags")
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response != null && response.getData() != null) {
                Object flag = response.getData().get("buyerWalletTopUpEnabled");
                if (flag instanceof Boolean enabled) {
                    return enabled;
                }
            }
        } catch (Exception ex) {
            log.warn("Wallet top-up flag unavailable, defaulting to enabled: {}", ex.getMessage());
        }
        return true;
    }

    public TdsConfig tdsConfig() {
        try {
            RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
            ApiResponse<TdsConfig> response = client.get()
                    .uri("/api/v1/internal/platform/tds-config")
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<TdsConfig>>() {});
            if (response != null && response.getData() != null
                    && response.getData().ratePercent() != null
                    && response.getData().exemptUpto() != null) {
                return response.getData();
            }
        } catch (Exception ex) {
            log.warn("TDS config unavailable, using 0.10% above ₹5,00,000");
        }
        return new TdsConfig(new BigDecimal("0.10"), new BigDecimal("500000.00"));
    }

    public record TdsConfig(BigDecimal ratePercent, BigDecimal exemptUpto) {
    }

    public MembershipConfig membershipConfig() {
        RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
        ApiResponse<MembershipConfig> response = client.get()
                .uri("/api/v1/internal/platform/membership-config")
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<MembershipConfig>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Membership config unavailable");
        }
        return response.getData();
    }

    public DeliveryPayoutConfig deliveryPayoutConfig(UUID townId) {
        return payoutConfigCache.get(townId.toString(), () -> loadDeliveryPayoutConfig(townId));
    }

    public PayoutRateTimeline payoutRateTimeline(UUID townId) {
        RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
        ApiResponse<PayoutRateTimeline> response = client.get()
                .uri("/api/v1/internal/towns/{townId}/payout-rate-timeline", townId)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<PayoutRateTimeline>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Payout rate timeline unavailable");
        }
        return response.getData();
    }

    private DeliveryPayoutConfig loadDeliveryPayoutConfig(UUID townId) {
        RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
        ApiResponse<DeliveryPayoutConfig> response = client.get()
                .uri("/api/v1/internal/towns/{townId}/delivery-payout-config", townId)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<DeliveryPayoutConfig>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Delivery payout config unavailable");
        }
        return response.getData();
    }

    public VendorAgentDeliveryConfig vendorAgentDeliveryConfig(UUID townId) {
        return vendorAgentConfigCache.get(townId.toString(), () -> loadVendorAgentDeliveryConfig(townId));
    }

    private VendorAgentDeliveryConfig loadVendorAgentDeliveryConfig(UUID townId) {
        RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
        ApiResponse<VendorAgentDeliveryConfig> response = client.get()
                .uri("/api/v1/internal/towns/{townId}/vendor-agent-delivery-config", townId)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<VendorAgentDeliveryConfig>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Vendor-agent delivery config unavailable");
        }
        return response.getData();
    }

    public TownOperationalConfig townConfig(UUID townId) {
        RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
        ApiResponse<TownOperationalConfig> response = client.get()
                .uri("/api/v1/internal/towns/{townId}/operational-config", townId)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<TownOperationalConfig>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Town config unavailable");
        }
        return response.getData();
    }

    public record MembershipConfig(
            boolean enabled,
            Slab quarterly,
            Slab halfYear,
            Slab annual
    ) {
        public Slab slab(String code) {
            if (code == null) return null;
            return switch (code.trim().toUpperCase()) {
                case "QUARTERLY" -> quarterly;
                case "HALF_YEAR" -> halfYear;
                case "ANNUAL" -> annual;
                default -> null;
            };
        }
    }

    public record Slab(String code, int months, BigDecimal price, int credits) {
    }

    public record VendorAgentDeliveryConfig(
            boolean enabled,
            BigDecimal vendorAgentPayoutAmount,
            BigDecimal hubPayoutAmount
    ) {
    }

    public record DeliveryPayoutConfig(Party agent, Party hub) {
        public record Party(boolean enabled, PerOrder perOrder, Franchise franchise, Franchise hubAllowance) {
        }

        public record PerOrder(
                boolean enabled,
                BigDecimal pickupAmount,
                BigDecimal lastMileAmount,
                BigDecimal completedOrderAmount
        ) {
        }

        public record Franchise(boolean enabled, String cadence, BigDecimal amount, String effectiveFrom) {
        }
    }

    public record PayoutRateTimeline(
            List<PayoutRateSlice> payout,
            List<VendorAgentRateSlice> vendorAgent
    ) {
    }

    public record PayoutRateSlice(java.time.Instant effectiveFrom, DeliveryPayoutConfig config) {
    }

    public record VendorAgentRateSlice(
            java.time.Instant effectiveFrom,
            java.time.Instant effectiveTo,
            boolean enabled,
            BigDecimal vendorAgentPayoutAmount,
            BigDecimal hubPayoutAmount
    ) {
        public VendorAgentDeliveryConfig asConfig() {
            return new VendorAgentDeliveryConfig(enabled, vendorAgentPayoutAmount, hubPayoutAmount);
        }
    }

    public void appendAdminAudit(
            String screenKey, String action, String summary, UUID actorId, UUID townId, UUID entityId) {
        appendAdminAudit(screenKey, action, summary, actorId, townId, entityId, null, null, null);
    }

    public void appendAdminAudit(
            String screenKey,
            String action,
            String summary,
            UUID actorId,
            UUID townId,
            UUID entityId,
            Map<String, Object> before,
            Map<String, Object> after,
            List<String> changeLines) {
        try {
            java.util.Map<String, Object> body = new java.util.LinkedHashMap<>();
            body.put("screenKey", screenKey);
            body.put("action", action);
            body.put("changeSummary", summary);
            body.put("actorUserId", actorId);
            body.put("actorRole", "SUPER_ADMIN");
            if (changeLines != null) body.put("entityType", "MEMBERSHIP");
            if (townId != null) body.put("townId", townId);
            if (entityId != null) body.put("entityId", entityId);
            if (before != null) body.put("beforeSnapshot", before);
            if (after != null) body.put("afterSnapshot", after);
            if (changeLines != null && !changeLines.isEmpty()) body.put("changeLines", changeLines);
            restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build()
                    .post()
                    .uri("/api/v1/internal/admin-audit")
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
        } catch (Exception ignored) {
        }
    }

    public record TownOperationalConfig(Boolean buyerMembershipEnabled) {
        public boolean sellsMembership() {
            return buyerMembershipEnabled == null || buyerMembershipEnabled;
        }
    }

    public TownSummary getTownSummary(UUID townId) {
        RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
        ApiResponse<TownSummary> response = client.get()
                .uri("/api/v1/internal/towns/{townId}/summary", townId)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<TownSummary>>() {});
        if (response == null || response.getData() == null) {
            throw new IllegalStateException("Town summary unavailable");
        }
        return response.getData();
    }

    public record TownSummary(String townCode, String stateCode, String displayName) {
    }
}
