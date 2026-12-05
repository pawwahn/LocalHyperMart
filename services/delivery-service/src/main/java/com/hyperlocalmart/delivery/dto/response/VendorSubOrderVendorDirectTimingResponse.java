package com.hyperlocalmart.delivery.dto.response;

import java.time.Instant;
import java.util.UUID;

public record VendorSubOrderVendorDirectTimingResponse(
        UUID vendorSubOrderId,
        Instant assignedAt,
        Instant completedAt) {
}