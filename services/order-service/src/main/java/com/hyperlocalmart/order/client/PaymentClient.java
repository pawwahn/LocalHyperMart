package com.hyperlocalmart.order.client;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.order.config.RestClientFactory;
import com.hyperlocalmart.order.config.PaymentServiceProperties;
import com.hyperlocalmart.order.dto.response.GatewayCheckoutResponse;
import com.hyperlocalmart.order.dto.response.PaymentInfoResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class PaymentClient implements SuccessfulOnlineTotalLookup {

    private final RestClientFactory restClients;
    private final PaymentServiceProperties paymentServiceProperties;

    public PaymentInfoResponse initiatePayment(
            UUID buyerId,
            UUID orderId,
            UUID townId,
            String gateway,
            String idempotencyKey,
            String buyerPhone,
            BigDecimal amount,
            String orderNumber,
            String orderStatus,
            String paymentMethod) {
        RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("orderId", orderId);
        body.put("townId", townId);
        body.put("gateway", gateway != null ? gateway : "RAZORPAY");
        if (buyerPhone != null && !buyerPhone.isBlank()) {
            body.put("buyerPhone", buyerPhone);
        }
        if (amount != null) {
            body.put("amount", amount);
        }
        if (orderNumber != null) {
            body.put("orderNumber", orderNumber);
        }
        if (orderStatus != null) {
            body.put("orderStatus", orderStatus);
        }
        if (paymentMethod != null) {
            body.put("paymentMethod", paymentMethod);
        }
        try {
            ApiResponse<PaymentInitiateResult> response = client.post()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/internal/payments/initiate")
                            .queryParam("buyerId", buyerId)
                            .build())
                    .header("Idempotency-Key", idempotencyKey != null ? idempotencyKey : UUID.randomUUID().toString())
                    .body(body)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<PaymentInitiateResult>>() {});
            if (response == null || response.getData() == null) {
                throw new BusinessException(ErrorCode.CONFLICT, "Could not start online payment");
            }
            PaymentInitiateResult data = response.getData();
            return PaymentInfoResponse.builder()
                    .paymentId(data.paymentId())
                    .status(data.status())
                    .upiIntent(data.upiIntent())
                    .qrPayload(data.qrPayload())
                    .checkout(data.checkout())
                    .build();
        } catch (ResourceAccessException ex) {
            throw new BusinessException(
                    ErrorCode.CONFLICT,
                    "Could not start online payment — payment service is busy. Wait a moment, refresh, and try again.");
        } catch (RestClientResponseException ex) {
            throw new BusinessException(ErrorCode.CONFLICT, paymentErrorMessage(ex));
        }
    }

    private static String paymentErrorMessage(RestClientResponseException ex) {
        String payload = ex.getResponseBodyAsString();
        if (payload != null && payload.contains("\"message\"")) {
            int start = payload.indexOf("\"message\"");
            int colon = payload.indexOf(':', start);
            int firstQuote = payload.indexOf('"', colon + 1);
            int secondQuote = firstQuote >= 0 ? payload.indexOf('"', firstQuote + 1) : -1;
            if (firstQuote >= 0 && secondQuote > firstQuote) {
                String msg = payload.substring(firstQuote + 1, secondQuote);
                if (!msg.isBlank() && !msg.equalsIgnoreCase("Internal server error")) {
                    return msg;
                }
            }
        }
        return "Could not start online payment. Try again.";
    }

    public void initiateRefund(UUID orderId, UUID buyerId, BigDecimal amount, String reason) {
        RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("orderId", orderId);
        body.put("amount", amount != null ? amount : BigDecimal.ZERO);
        body.put("reason", reason != null ? reason : "");
        client.post()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/internal/payments/refunds")
                        .queryParam("buyerId", buyerId)
                        .build())
                .body(body)
                .retrieve()
                .toBodilessEntity();
    }

    /**
     * Full refund of the successful gateway capture, if any.
     * Uses payment-service captured amount (not shrunk order.totalAmount).
     * @return refunded amount, or ZERO when no SUCCESS payment exists
     */
    public BigDecimal refundSuccessfulPaymentIfAny(UUID orderId, UUID buyerId, String reason) {
        try {
            RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
            Map<String, Object> body = new java.util.HashMap<>();
            body.put("orderId", orderId);
            body.put("amount", BigDecimal.ZERO); // ignored — payment-service refunds capture amount
            body.put("reason", reason != null ? reason : "");
            ApiResponse<RefundResult> response = client.post()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/internal/payments/refunds")
                            .queryParam("buyerId", buyerId)
                            .build())
                    .body(body)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<RefundResult>>() {});
            if (response == null || response.getData() == null || response.getData().amount() == null) {
                return BigDecimal.ZERO;
            }
            return response.getData().amount();
        } catch (RestClientResponseException ex) {
            String payload = ex.getResponseBodyAsString();
            if (ex.getStatusCode().value() == 404
                    || (payload != null && payload.toLowerCase().contains("successful payment not found"))) {
                return BigDecimal.ZERO;
            }
            throw new IllegalStateException("Refund failed: " + ex.getMessage(), ex);
        }
    }

    public BigDecimal getWalletBalance(UUID userId) {
        RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
        ApiResponse<WalletBalanceResult> response = client.get()
                .uri("/api/v1/internal/wallet/{userId}", userId)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<WalletBalanceResult>>() {});
        if (response == null || response.getData() == null || response.getData().balance() == null) {
            return BigDecimal.ZERO;
        }
        return response.getData().balance();
    }

    public BigDecimal creditWallet(UUID userId, BigDecimal amount, String referenceType, UUID referenceId,
                                   UUID orderId, UUID orderItemId, String note) {
        RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("userId", userId);
        body.put("amount", amount);
        body.put("referenceType", referenceType);
        body.put("referenceId", referenceId);
        body.put("orderId", orderId);
        body.put("orderItemId", orderItemId);
        body.put("note", note != null ? note : "");
        ApiResponse<WalletBalanceResult> response = client.post()
                .uri("/api/v1/internal/wallet/credit")
                .body(body)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<WalletBalanceResult>>() {});
        if (response == null || response.getData() == null || response.getData().balance() == null) {
            throw new IllegalStateException("Wallet credit failed");
        }
        return response.getData().balance();
    }

    public record DriverHirePerRideFeeSnapshot(BigDecimal amount, Instant recordedAt, boolean billed) {}

    public Optional<DriverHirePerRideFeeSnapshot> findDriverHirePerRideFee(UUID orderId) {
        if (orderId == null) {
            return Optional.empty();
        }
        RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
        try {
            ApiResponse<Map<String, Object>> response = client.get()
                    .uri("/api/v1/internal/payments/driver-hire/per-ride-fee/order/{orderId}", orderId)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Map<String, Object>>>() {});
            if (response == null || response.getData() == null) {
                return Optional.empty();
            }
            Map<String, Object> data = response.getData();
            Object amount = data.get("amount");
            Object recordedAt = data.get("recordedAt");
            Object billed = data.get("billedToDriver");
            if (amount == null) {
                return Optional.empty();
            }
            BigDecimal fee = amount instanceof BigDecimal b ? b : new BigDecimal(amount.toString());
            Instant at = recordedAt instanceof Instant i ? i : (recordedAt != null ? Instant.parse(recordedAt.toString()) : null);
            boolean billedFlag = billed instanceof Boolean b ? b : Boolean.parseBoolean(String.valueOf(billed));
            return Optional.of(new DriverHirePerRideFeeSnapshot(fee, at, billedFlag));
        } catch (RuntimeException ex) {
            log.debug("Driver hire per-ride fee lookup failed for {}: {}", orderId, ex.getMessage());
            return Optional.empty();
        }
    }

    public void recordDriverHirePerRideFee(
            UUID orderId,
            UUID townId,
            UUID driverUserId,
            String orderNumber,
            BigDecimal amount) {
        if (amount == null || amount.signum() <= 0) {
            return;
        }
        RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
        Map<String, Object> body = new HashMap<>();
        body.put("orderId", orderId);
        body.put("townId", townId);
        body.put("driverUserId", driverUserId);
        body.put("orderNumber", orderNumber);
        body.put("amount", amount);
        try {
            client.post()
                    .uri("/api/v1/internal/payments/driver-hire/per-ride-fee")
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RuntimeException ex) {
            log.warn("Could not record driver hire per-ride fee for {}: {}", orderNumber, ex.getMessage());
        }
    }

    public BigDecimal debitWallet(UUID userId, BigDecimal amount, String referenceType, UUID referenceId,
                                  UUID orderId, String note) {
        RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("userId", userId);
        body.put("amount", amount);
        body.put("referenceType", referenceType);
        body.put("referenceId", referenceId);
        body.put("orderId", orderId);
        body.put("note", note != null ? note : "");
        try {
            ApiResponse<WalletBalanceResult> response = client.post()
                    .uri("/api/v1/internal/wallet/debit")
                    .body(body)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<WalletBalanceResult>>() {});
            if (response == null || response.getData() == null || response.getData().balance() == null) {
                throw new IllegalStateException("Wallet debit failed");
            }
            return response.getData().balance();
        } catch (RestClientResponseException ex) {
            String payload = ex.getResponseBodyAsString();
            if (payload != null && payload.toLowerCase().contains("insufficient")) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Insufficient store credit");
            }
            throw new IllegalStateException("Wallet debit failed: " + ex.getMessage(), ex);
        }
    }

    /**
     * Debit vendor future payout by the claim credit amount (idempotent on claimId).
     */
    public void recordVendorClaimChargeback(
            UUID townId,
            UUID vendorId,
            UUID shopId,
            UUID claimId,
            UUID orderId,
            String orderNumber,
            UUID orderItemId,
            UUID subOrderId,
            BigDecimal amount,
            String reason) {
        RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("townId", townId);
        body.put("vendorId", vendorId);
        body.put("shopId", shopId);
        body.put("claimId", claimId);
        body.put("orderId", orderId);
        body.put("orderNumber", orderNumber);
        body.put("orderItemId", orderItemId);
        body.put("subOrderId", subOrderId);
        body.put("amount", amount);
        body.put("reason", reason != null ? reason : "");
        try {
            client.post()
                    .uri("/api/v1/internal/settlements/vendor-adjustments")
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException ex) {
            throw new IllegalStateException("Vendor claim chargeback failed: " + ex.getMessage(), ex);
        }
    }

    /**
     * Sum of SUCCESS gateway captures for this order (source of truth for partial prepay).
     * Returns null when payment-service is unreachable.
     */
    @Override
    public BigDecimal sumSuccessfulPaymentsForOrder(UUID orderId) {
        if (orderId == null) {
            return null;
        }
        Map<UUID, BigDecimal> batch = sumSuccessfulPaymentsForOrders(List.of(orderId));
        return batch.get(orderId);
    }

    /** Pull captured amount from Razorpay/Cashfree when local row is still PENDING after buyer checkout. */
    public void reconcileOrderFromGateway(UUID buyerId, UUID orderId) {
        if (buyerId == null || orderId == null) {
            return;
        }
        try {
            RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
            client.post()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/internal/payments/orders/{orderId}/reconcile-gateway")
                            .queryParam("buyerId", buyerId)
                            .build(orderId))
                    .retrieve()
                    .toBodilessEntity();
        } catch (RuntimeException ex) {
            log.warn("Gateway reconcile failed for orderId={}: {}", orderId, ex.getMessage());
        }
    }

    public Map<UUID, BigDecimal> sumSuccessfulPaymentsForOrders(Collection<UUID> orderIds) {
        if (orderIds == null || orderIds.isEmpty()) {
            return Map.of();
        }
        List<UUID> ids = orderIds.stream().filter(java.util.Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<UUID, BigDecimal> out = new HashMap<>();
        try {
            RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
            for (int i = 0; i < ids.size(); i += 400) {
                List<UUID> chunk = ids.subList(i, Math.min(i + 400, ids.size()));
                ApiResponse<List<CollectedSuccessBatchRow>> response = client.post()
                        .uri("/api/v1/internal/payments/orders/collected-success/batch")
                        .body(Map.of("orderIds", chunk))
                        .retrieve()
                        .body(new ParameterizedTypeReference<ApiResponse<List<CollectedSuccessBatchRow>>>() {});
                if (response == null || response.getData() == null) {
                    continue;
                }
                for (CollectedSuccessBatchRow row : response.getData()) {
                    if (row != null && row.orderId() != null && row.amount() != null) {
                        out.put(row.orderId(), row.amount());
                    }
                }
            }
        } catch (RuntimeException ex) {
            return Map.of();
        }
        return out;
    }

    public record CollectedSuccessBatchRow(UUID orderId, BigDecimal amount) {
    }

    public record CancellationPenaltyOrderRef(UUID orderId, String orderNumber) {
    }

  /** Order IDs that already have a cancellation penalty bill or collection. */
    public Set<UUID> findCancellationPenaltyOrderIds(Collection<CancellationPenaltyOrderRef> orders) {
        if (orders == null || orders.isEmpty()) {
            return Set.of();
        }
        List<Map<String, Object>> payload = orders.stream()
                .filter(o -> o != null && o.orderId() != null)
                .map(o -> {
                    Map<String, Object> row = new HashMap<>();
                    row.put("orderId", o.orderId());
                    if (o.orderNumber() != null && !o.orderNumber().isBlank()) {
                        row.put("orderNumber", o.orderNumber().trim());
                    }
                    return row;
                })
                .toList();
        if (payload.isEmpty()) {
            return Set.of();
        }
        try {
            RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
            ApiResponse<List<UUID>> response = client.post()
                    .uri("/api/v1/internal/settlements/cancellation-penalties/lookup")
                    .body(Map.of("orders", payload))
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<List<UUID>>>() {});
            if (response == null || response.getData() == null) {
                return Set.of();
            }
            return new java.util.HashSet<>(response.getData());
        } catch (RuntimeException ex) {
            return Set.of();
        }
    }

    public record PaymentInitiateResult(
            UUID paymentId,
            UUID orderId,
            String status,
            String upiIntent,
            String qrPayload,
            GatewayCheckoutResponse checkout
    ) {
    }

    public record WalletBalanceResult(UUID userId, BigDecimal balance, String status) {
    }

    public record RefundResult(UUID refundId, UUID paymentId, UUID orderId, BigDecimal amount, String status) {
    }

    public ConsumeMembershipResult tryConsumeMembership(UUID buyerId, UUID orderId, BigDecimal quotedDeliveryFee) {
        try {
            RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
            Map<String, Object> body = new java.util.HashMap<>();
            body.put("buyerId", buyerId);
            body.put("orderId", orderId);
            body.put("quotedDeliveryFee", quotedDeliveryFee == null ? BigDecimal.ZERO : quotedDeliveryFee);
            ApiResponse<ConsumeMembershipResult> response = client.post()
                    .uri("/api/v1/internal/memberships/consume")
                    .body(body)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<ConsumeMembershipResult>>() {});
            if (response == null || response.getData() == null) {
                return new ConsumeMembershipResult(false, 0, BigDecimal.ZERO);
            }
            return response.getData();
        } catch (RuntimeException ex) {
            return new ConsumeMembershipResult(false, 0, BigDecimal.ZERO);
        }
    }

    public void restoreMembershipCredit(UUID buyerId, UUID orderId, String reason) {
        try {
            RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
            Map<String, Object> body = new java.util.HashMap<>();
            body.put("buyerId", buyerId);
            body.put("orderId", orderId);
            body.put("reason", reason != null ? reason : "");
            client.post()
                    .uri("/api/v1/internal/memberships/restore")
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RuntimeException ignored) {
            // Fulfillment should not fail if membership restore is briefly down.
        }
    }

    public record ConsumeMembershipResult(boolean applied, int creditsRemaining, BigDecimal waivedAmount) {
    }

    public UUID reserveBundledMembership(
            UUID buyerId,
            String buyerPhone,
            UUID townId,
            String slab,
            UUID orderId,
            boolean codOrder,
            String idempotencyKey) {
        RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("buyerId", buyerId);
        body.put("buyerPhone", buyerPhone);
        body.put("townId", townId);
        body.put("slab", slab);
        body.put("orderId", orderId);
        body.put("codOrder", codOrder);
        if (idempotencyKey != null) {
            body.put("idempotencyKey", idempotencyKey);
        }
        ApiResponse<UUID> response = client.post()
                .uri("/api/v1/internal/memberships/bundle/reserve")
                .body(body)
                .retrieve()
                .body(new ParameterizedTypeReference<ApiResponse<UUID>>() {});
        if (response == null || response.getData() == null) {
            throw new BusinessException(ErrorCode.CONFLICT, "Could not add membership plan to order");
        }
        return response.getData();
    }

    public void cancelBundledMembership(UUID orderId) {
        try {
            RestClient client = restClients.forBaseUrl(paymentServiceProperties.getBaseUrl());
            client.post()
                    .uri("/api/v1/internal/memberships/bundle/cancel/{orderId}", orderId)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RuntimeException ignored) {
            // Best-effort cleanup.
        }
    }
}
