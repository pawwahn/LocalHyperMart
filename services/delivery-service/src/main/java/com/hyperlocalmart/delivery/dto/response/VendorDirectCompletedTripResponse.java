package com.hyperlocalmart.delivery.dto.response;

import lombok.Builder;
import lombok.Value;

import java.time.Instant;
import java.util.UUID;

@Value
@Builder
public class VendorDirectCompletedTripResponse {
    UUID orderId;
    UUID vendorSubOrderId;
    String orderNumber;
    UUID vendorId;
    String shopName;
    String shopPhone;
    Instant completedAt;
}