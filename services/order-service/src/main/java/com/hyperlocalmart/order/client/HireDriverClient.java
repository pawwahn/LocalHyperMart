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
    }

    public Map<UUID, HireDriverCard> buyerAssignedCards(List<UUID> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Map.of();
        }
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
}