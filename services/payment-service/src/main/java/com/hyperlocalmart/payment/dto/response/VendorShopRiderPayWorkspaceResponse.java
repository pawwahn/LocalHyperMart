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
public class VendorShopRiderPayWorkspaceResponse {
    UUID vendorId;
    String from;
    String to;
    BigDecimal ratePerDelivery;
  @Builder.Default
    List<AgentRow> agents = new ArrayList<>();

    @Value
    @Builder
    public static class AgentRow {
        UUID agentId;
        String agentName;
        String agentPhone;
        long deliveries;
        BigDecimal owed;
        BigDecimal paid;
        BigDecimal due;
        @Builder.Default
        List<TripRow> trips = new ArrayList<>();
    }

    @Value
    @Builder
    public static class TripRow {
        UUID orderId;
        String orderNumber;
        Instant completedAt;
        BigDecimal amount;
        boolean paid;
        Instant paidAt;
        String paymentMethod;
    }
}