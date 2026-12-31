package com.hyperlocalmart.order.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.order.config.RestClientFactory;
import com.hyperlocalmart.order.config.UserServiceProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class HireDriverClient {

    private final RestClientFactory restClients;
    private final UserServiceProperties userServiceProperties;

    public List<HireDriverCard> bookable(UUID townId, LocalDate tripDate) {
        RestClient client = restClients.forBaseUrl(userServiceProperties.getBaseUrl());
        ApiResponse<List<HireDriverCard>> response = client.get()
                .uri("/api/v1/internal/hire-drivers?townId={townId}&tripDate={tripDate}", townId, tripDate)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
        if (response == null || response.getData() == null) {
            return List.of();
        }
        return response.getData();
    }

    public void blockBookingDates(UUID driverUserId, UUID bookingOrderId, List<LocalDate> dates) {
        if (driverUserId == null || bookingOrderId == null || dates == null || dates.isEmpty()) {
            return;
        }
        RestClient client = restClients.forBaseUrl(userServiceProperties.getBaseUrl());
        client.post()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/internal/hire-drivers/{userId}/booking-blocks")
                        .queryParam("bookingOrderId", bookingOrderId)
                        .build(driverUserId))
                .body(dates)
                .retrieve()
                .toBodilessEntity();
    }

    public Map<UUID, HireDriverCard> cards(List<UUID> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Map.of();
        }
        try {
            RestClient client = restClients.forBaseUrl(userServiceProperties.getBaseUrl());
            ApiResponse<Map<UUID, HireDriverCard>> response = client.post()
                    .uri("/api/v1/internal/hire-drivers/cards")
                    .body(userIds)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (response == null || response.getData() == null) {
                return Map.of();
            }
            return response.getData();
        } catch (RuntimeException ex) {
            return Map.of();
        }
    }

    public Map<UUID, HireDriverCard> buyerAssignedCards(List<UUID> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Map.of();
        }
        try {
            RestClient client = restClients.forBaseUrl(userServiceProperties.getBaseUrl());
            ApiResponse<Map<UUID, HireDriverCard>> response = client.post()
                    .uri("/api/v1/internal/hire-drivers/buyer-assigned-cards")
                    .body(userIds)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (response == null || response.getData() == null) {
                return Map.of();
            }
            return response.getData();
        } catch (RuntimeException ex) {
            return Map.of();
        }
    }

    public record HireDriverCard(
            UUID userId,
            String displayName,
            BigDecimal displayRating,
            BigDecimal ratePerDay,
            BigDecimal ratePerHour,
            BigDecimal ratePer6Hours,
            BigDecimal ratePer12Hours,
            BigDecimal rateNightStayPerDay,
            BigDecimal rateNightPerHour,
            BigDecimal serviceCharge,
            BigDecimal experienceYears,
            String experienceNotes,
            boolean online,
            boolean haltingAvailable,
            String phone,
            String aadhaarLast4,
            String drivingLicenseLast4,
            UUID homeTownId,
            String homeTownDisplayName,
            Double distanceKm) {}

    public void releaseBookingBlocks(UUID driverUserId, UUID bookingOrderId) {
        if (driverUserId == null || bookingOrderId == null) {
            return;
        }
        RestClient client = restClients.forBaseUrl(userServiceProperties.getBaseUrl());
        client.delete()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/internal/hire-drivers/{userId}/booking-blocks")
                        .queryParam("bookingOrderId", bookingOrderId)
                        .build(driverUserId))
                .retrieve()
                .toBodilessEntity();
    }

    public record AcceptDutyEligibility(
            boolean eligible,
            String message,
            BigDecimal securityDepositBalance,
            BigDecimal noShowPenaltyAmount) {}

    public record NoShowPenaltyResult(
            BigDecimal penaltyRequested, BigDecimal penaltyDeducted, BigDecimal depositBalance) {}

    public AcceptDutyEligibility acceptDutyEligibility(UUID driverUserId, UUID townId) {
        if (driverUserId == null || townId == null) {
            return new AcceptDutyEligibility(false, "Invalid driver", BigDecimal.ZERO, BigDecimal.ZERO);
        }
        RestClient client = restClients.forBaseUrl(userServiceProperties.getBaseUrl());
        try {
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/internal/hire-drivers/{userId}/accept-duty-eligibility")
                            .queryParam("townId", townId)
                            .build(driverUserId))
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (response == null || response.getData() == null) {
                return new AcceptDutyEligibility(false, "Could not verify security deposit", BigDecimal.ZERO, BigDecimal.ZERO);
            }
            Map<String, Object> data = response.getData();
            boolean eligible = Boolean.TRUE.equals(data.get("eligible"));
            String message = data.get("message") == null ? "" : String.valueOf(data.get("message"));
            return new AcceptDutyEligibility(
                    eligible,
                    message,
                    money(data.get("securityDepositBalance")),
                    money(data.get("noShowPenaltyAmount")));
        } catch (RuntimeException ex) {
            return new AcceptDutyEligibility(false, "Could not verify security deposit", BigDecimal.ZERO, BigDecimal.ZERO);
        }
    }

    public NoShowPenaltyResult applyNoShowPenalty(
            UUID driverUserId, UUID townId, UUID orderId, BigDecimal penaltyAmount, String orderNumber) {
        if (driverUserId == null || townId == null || orderId == null) {
            return new NoShowPenaltyResult(penaltyAmount, BigDecimal.ZERO, BigDecimal.ZERO);
        }
        RestClient client = restClients.forBaseUrl(userServiceProperties.getBaseUrl());
        Map<String, Object> body = new HashMap<>();
        body.put("userId", driverUserId);
        body.put("townId", townId);
        body.put("orderId", orderId);
        body.put("penaltyAmount", penaltyAmount);
        body.put("orderNumber", orderNumber);
        ApiResponse<Map<String, Object>> response = client.post()
                .uri("/api/v1/internal/hire-drivers/no-show-penalty")
                .body(body)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
        if (response == null || response.getData() == null) {
            return new NoShowPenaltyResult(penaltyAmount, BigDecimal.ZERO, BigDecimal.ZERO);
        }
        Map<String, Object> data = response.getData();
        return new NoShowPenaltyResult(
                money(data.get("penaltyRequested")),
                money(data.get("penaltyDeducted")),
                money(data.get("securityDepositBalance")));
    }

    public void applyRatingAggregate(UUID userId, BigDecimal ratingScore, int ratingCount) {
        if (userId == null || ratingScore == null) {
            return;
        }
        Map<String, Object> body = new HashMap<>();
        body.put("ratingScore", ratingScore);
        body.put("ratingCount", ratingCount);
        RestClient client = restClients.forBaseUrl(userServiceProperties.getBaseUrl());
        client.post()
                .uri("/api/v1/internal/hire-drivers/{userId}/rating-aggregate", userId)
                .body(body)
                .retrieve()
                .toBodilessEntity();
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
}