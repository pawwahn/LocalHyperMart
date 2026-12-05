package com.hyperlocalmart.delivery.dto.response;

import java.time.Instant;
import java.util.UUID;

public record VendorSubOrderCompletionTimeResponse(UUID vendorSubOrderId, Instant completedAt) {
}