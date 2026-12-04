package com.hyperlocalmart.payment.dto.response;

import lombok.Builder;
import lombok.Value;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Value
@Builder
public class AgentShopPayCalendarResponse {
    UUID agentId;
    String from;
    String to;
    BigDecimal earned;
    BigDecimal paidByShop;
    BigDecimal due;

    @Builder.Default
    List<Day> days = new ArrayList<>();

    @Value
    @Builder
    public static class Day {
        String date;
        BigDecimal earned;
        BigDecimal paidByShop;
        BigDecimal due;
        long tripCount;
        @Builder.Default
        List<Trip> trips = new ArrayList<>();
    }

    @Value
    @Builder
    public static class Trip {
        UUID orderId;
        String orderNumber;
        UUID vendorId;
        String shopName;
        String shopPhone;
        Instant completedAt;
        BigDecimal amount;
        boolean paidByShop;
        Instant paidAt;
    }
}