package com.hyperlocalmart.user.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.user.config.TownServiceProperties;
import lombok.Builder;
import lombok.RequiredArgsConstructor;
import lombok.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class TownPlatformClient {

    private final RestClient.Builder restClientBuilder;
    private final TownServiceProperties townServiceProperties;

    @Value
    @Builder
    public static class ReferralConfig {
        boolean enabled;
        BigDecimal referrerRewardAmount;
        BigDecimal refereeRewardAmount;
        String shareBaseUrl;
        String shareMessageTemplate;
    }

    public ReferralConfig getReferralConfig() {
        try {
            RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/platform/referral-config")
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return disabled();
            }
            Map<String, Object> data = response.getData();
            return ReferralConfig.builder()
                    .enabled(bool(data.get("enabled")))
                    .referrerRewardAmount(money(data.get("referrerRewardAmount")))
                    .refereeRewardAmount(money(data.get("refereeRewardAmount")))
                    .shareBaseUrl(str(data.get("shareBaseUrl")))
                    .shareMessageTemplate(str(data.get("shareMessageTemplate")))
                    .build();
        } catch (Exception ex) {
            return disabled();
        }
    }

    private static ReferralConfig disabled() {
        return ReferralConfig.builder()
                .enabled(false)
                .referrerRewardAmount(BigDecimal.ZERO)
                .refereeRewardAmount(BigDecimal.ZERO)
                .shareBaseUrl("")
                .shareMessageTemplate("")
                .build();
    }

    private static boolean bool(Object raw) {
        if (raw instanceof Boolean b) {
            return b;
        }
        return "true".equalsIgnoreCase(String.valueOf(raw));
    }

    private static String str(Object raw) {
        return raw == null ? "" : String.valueOf(raw).trim();
    }

    private static BigDecimal money(Object raw) {
        if (raw instanceof Number n) {
            return BigDecimal.valueOf(n.doubleValue());
        }
        if (raw instanceof String s && !s.isBlank()) {
            return new BigDecimal(s.trim());
        }
        return BigDecimal.ZERO;
    }

    @Value
    @Builder
    public static class DriverHirePlatformConfig {
        BigDecimal monthlySubscriptionAmount;
        BigDecimal yearlySubscriptionAmount;
        BigDecimal perRidePlatformFee;
        boolean subscriptionModeEnabled;
    }

    public HomeServicesPlatformConfig getHomeServicesPlatform() {
        try {
            RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/platform/home-services")
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return HomeServicesPlatformConfig.builder()
                        .hubTechnicianApprovalEnabled(false)
                        .inviteRingMinutes(2)
                        .build();
            }
            Map<String, Object> data = response.getData();
            int minutes = 2;
            Object ring = data.get("inviteRingMinutes");
            if (ring instanceof Number n) {
                minutes = n.intValue();
            }
            return HomeServicesPlatformConfig.builder()
                    .hubTechnicianApprovalEnabled(bool(data.get("hubTechnicianApprovalEnabled")))
                    .inviteRingMinutes(Math.max(1, minutes))
                    .build();
        } catch (Exception ex) {
            return HomeServicesPlatformConfig.builder()
                    .hubTechnicianApprovalEnabled(false)
                    .inviteRingMinutes(2)
                    .build();
        }
    }

    @Value
    @Builder
    public static class HomeServicesPlatformConfig {
        boolean hubTechnicianApprovalEnabled;
        int inviteRingMinutes;
    }

    public DriverHirePlatformConfig getDriverHirePlatform() {
        try {
            RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/platform/driver-hire")
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return DriverHirePlatformConfig.builder()
                        .monthlySubscriptionAmount(BigDecimal.ZERO)
                        .yearlySubscriptionAmount(BigDecimal.ZERO)
                        .perRidePlatformFee(BigDecimal.ZERO)
                        .subscriptionModeEnabled(false)
                        .build();
            }
            Map<String, Object> data = response.getData();
            return DriverHirePlatformConfig.builder()
                    .monthlySubscriptionAmount(money(data.get("monthlySubscriptionAmount")))
                    .yearlySubscriptionAmount(money(data.get("yearlySubscriptionAmount")))
                    .perRidePlatformFee(money(data.get("perRidePlatformFee")))
                    .subscriptionModeEnabled(bool(data.get("subscriptionModeEnabled")))
                    .build();
        } catch (Exception ex) {
            return DriverHirePlatformConfig.builder()
                    .monthlySubscriptionAmount(BigDecimal.ZERO)
                    .yearlySubscriptionAmount(BigDecimal.ZERO)
                    .perRidePlatformFee(BigDecimal.ZERO)
                    .subscriptionModeEnabled(false)
                    .build();
        }
    }

    public boolean resolveDriverHireSubscriptionModeEnabled(UUID townId) {
        if (townId == null) {
            return getDriverHirePlatform().isSubscriptionModeEnabled();
        }
        try {
            RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/driver-hire-subscription", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response != null && response.getData() != null) {
                return bool(response.getData().get("subscriptionModeEnabled"));
            }
        } catch (Exception ignored) {
            // fall through
        }
        return getDriverHirePlatform().isSubscriptionModeEnabled();
    }

    /** Town-configured driver subscription, with platform defaults when town leaves amount at zero. */
    public DriverHirePlatformConfig resolveDriverSubscription(UUID townId) {
        BigDecimal monthly = BigDecimal.ZERO;
        BigDecimal yearly = BigDecimal.ZERO;
        if (townId != null) {
            try {
                RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
                ApiResponse<Map<String, Object>> response = client.get()
                        .uri("/api/v1/internal/towns/{townId}/driver-hire-subscription", townId)
                        .retrieve()
                        .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
                if (response != null && response.getData() != null) {
                    Map<String, Object> data = response.getData();
                    monthly = money(data.get("monthlySubscriptionAmount"));
                    yearly = money(data.get("yearlySubscriptionAmount"));
                }
            } catch (Exception ignored) {
                // fall through to platform defaults
            }
        }
        DriverHirePlatformConfig platform = getDriverHirePlatform();
        if (monthly.compareTo(BigDecimal.ZERO) <= 0) {
            monthly = platform.getMonthlySubscriptionAmount() != null
                    ? platform.getMonthlySubscriptionAmount()
                    : BigDecimal.ZERO;
        }
        if (yearly.compareTo(BigDecimal.ZERO) <= 0) {
            yearly = platform.getYearlySubscriptionAmount() != null
                    ? platform.getYearlySubscriptionAmount()
                    : BigDecimal.ZERO;
        }
        boolean subscriptionMode = platform.isSubscriptionModeEnabled();
        if (townId != null) {
            subscriptionMode = resolveDriverHireSubscriptionModeEnabled(townId);
        }
        return DriverHirePlatformConfig.builder()
                .monthlySubscriptionAmount(monthly)
                .yearlySubscriptionAmount(yearly)
                .perRidePlatformFee(platform.getPerRidePlatformFee())
                .subscriptionModeEnabled(subscriptionMode)
                .build();
    }

    @Value
    @Builder
    public static class DriverHireDutyPolicy {
        BigDecimal securityDepositAmount;
        BigDecimal noShowPenaltyAmount;
        int noShowGraceMinutes;
        int dutyReminderMinutesBefore;
    }

    public List<TownAcceptRechargePlan> resolveAcceptRechargePlans(UUID townId) {
        if (townId == null) {
            return Collections.emptyList();
        }
        try {
            RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
            ApiResponse<List<Map<String, Object>>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/driver-hire-accept-recharge-plans", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<List<Map<String, Object>>>>() {});
            if (response == null || response.getData() == null) {
                return Collections.emptyList();
            }
            List<TownAcceptRechargePlan> out = new ArrayList<>();
            for (Map<String, Object> row : response.getData()) {
                if (row == null) {
                    continue;
                }
                Object idRaw = row.get("id");
                if (idRaw == null) {
                    continue;
                }
                UUID id = UUID.fromString(String.valueOf(idRaw));
                BigDecimal amount = money(row.get("amountInr"));
                int credits = intVal(row.get("acceptCredits"), 0);
                if (amount.compareTo(BigDecimal.ZERO) <= 0 || credits <= 0) {
                    continue;
                }
                boolean active = row.get("active") == null || bool(row.get("active"));
                if (!active) {
                    continue;
                }
                out.add(TownAcceptRechargePlan.builder()
                        .id(id)
                        .label(str(row.get("label")))
                        .amountInr(amount)
                        .acceptCredits(credits)
                        .sortOrder(intVal(row.get("sortOrder"), 0))
                        .active(true)
                        .build());
            }
            out.sort((a, b) -> Integer.compare(a.getSortOrder(), b.getSortOrder()));
            return out;
        } catch (Exception ignored) {
            return Collections.emptyList();
        }
    }

    public DriverHireDutyPolicy resolveDriverHireDutyPolicy(UUID townId) {
        if (townId == null) {
            return defaultDutyPolicy();
        }
        try {
            RestClient client = restClientBuilder.baseUrl(townServiceProperties.getBaseUrl()).build();
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/towns/{townId}/driver-hire-duty-policy", townId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return defaultDutyPolicy();
            }
            Map<String, Object> data = response.getData();
            return DriverHireDutyPolicy.builder()
                    .securityDepositAmount(money(data.get("securityDepositAmount")))
                    .noShowPenaltyAmount(money(data.get("noShowPenaltyAmount")))
                    .noShowGraceMinutes(intVal(data.get("noShowGraceMinutes"), 90))
                    .dutyReminderMinutesBefore(intVal(data.get("dutyReminderMinutesBefore"), 60))
                    .build();
        } catch (Exception ex) {
            return defaultDutyPolicy();
        }
    }

    private static DriverHireDutyPolicy defaultDutyPolicy() {
        return DriverHireDutyPolicy.builder()
                .securityDepositAmount(new BigDecimal("1000"))
                .noShowPenaltyAmount(new BigDecimal("500"))
                .noShowGraceMinutes(90)
                .dutyReminderMinutesBefore(60)
                .build();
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
}
