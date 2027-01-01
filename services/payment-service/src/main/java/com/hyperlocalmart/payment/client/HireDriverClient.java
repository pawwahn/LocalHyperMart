package com.hyperlocalmart.payment.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.payment.client.dto.HireDriverAcceptRechargeLedgerRow;
import com.hyperlocalmart.payment.client.dto.HireDriverSecurityDepositRefundRow;
import com.hyperlocalmart.payment.client.dto.HireDriverSecurityDepositTopUpLedgerRow;
import com.hyperlocalmart.payment.client.dto.HireDriverSubscriptionLedgerRow;
import com.hyperlocalmart.payment.config.UserServiceProperties;
import com.hyperlocalmart.payment.entity.Payment;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class HireDriverClient {

    private final RestClient.Builder restClientBuilder;
    private final UserServiceProperties userServiceProperties;

    public boolean completeSecurityDepositTopUpFromGateway(String gatewayOrderId, String gatewayPaymentId) {
        if (gatewayOrderId == null || gatewayOrderId.isBlank()) {
            return false;
        }
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<Boolean> response = client.post()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/internal/hire-drivers/security-deposit/top-up/gateway-paid")
                            .queryParam("gatewayOrderId", gatewayOrderId)
                            .queryParam("gatewayPaymentId", gatewayPaymentId == null ? "" : gatewayPaymentId)
                            .build())
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Boolean>>() {});
            return response != null && Boolean.TRUE.equals(response.getData());
        } catch (RestClientResponseException ex) {
            log.debug("Hire driver security deposit top-up gateway completion skipped: {}", ex.getMessage());
            return false;
        }
    }

    public boolean completeAcceptRechargeFromGateway(String gatewayOrderId, String gatewayPaymentId) {
        if (gatewayOrderId == null || gatewayOrderId.isBlank()) {
            return false;
        }
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<Boolean> response = client.post()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/internal/hire-drivers/accept-recharge/gateway-paid")
                            .queryParam("gatewayOrderId", gatewayOrderId)
                            .queryParam("gatewayPaymentId", gatewayPaymentId == null ? "" : gatewayPaymentId)
                            .build())
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Boolean>>() {});
            return response != null && Boolean.TRUE.equals(response.getData());
        } catch (RestClientResponseException ex) {
            log.debug("Hire driver accept top-up gateway completion skipped: {}", ex.getMessage());
            return false;
        }
    }

    public boolean completeSubscriptionFromGateway(String gatewayOrderId, String gatewayPaymentId) {
        if (gatewayOrderId == null || gatewayOrderId.isBlank()) {
            return false;
        }
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<Boolean> response = client.post()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/internal/hire-drivers/subscription/gateway-paid")
                            .queryParam("gatewayOrderId", gatewayOrderId)
                            .queryParam("gatewayPaymentId", gatewayPaymentId == null ? "" : gatewayPaymentId)
                            .build())
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<Boolean>>() {});
            return response != null && Boolean.TRUE.equals(response.getData());
        } catch (RestClientResponseException ex) {
            log.debug("Hire driver gateway completion skipped: {}", ex.getMessage());
            return false;
        }
    }

    public Optional<String> displayName(UUID driverUserId) {
        if (driverUserId == null) {
            return Optional.empty();
        }
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<Map<UUID, Map<String, Object>>> response = client.post()
                    .uri("/api/v1/internal/hire-drivers/cards")
                    .body(List.of(driverUserId))
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (response == null || response.getData() == null) {
                return Optional.empty();
            }
            Map<String, Object> card = response.getData().get(driverUserId);
            if (card == null) {
                return Optional.empty();
            }
            Object name = card.get("displayName");
            if (name == null) {
                return Optional.empty();
            }
            String text = name.toString().trim();
            return text.isEmpty() ? Optional.empty() : Optional.of(text);
        } catch (RestClientResponseException ex) {
            log.debug("Hire driver name lookup failed for {}: {}", driverUserId, ex.getMessage());
            return Optional.empty();
        }
    }

    public List<HireDriverSubscriptionLedgerRow> listPaidSubscriptionsForLedger(
            Instant start, Instant endExclusive, UUID townId) {
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<List<HireDriverSubscriptionLedgerRow>> response = client.get()
                    .uri(uriBuilder -> {
                        var b = uriBuilder
                                .path("/api/v1/internal/hire-drivers/subscription/ledger-paid")
                                .queryParam("from", start.toString())
                                .queryParam("to", endExclusive.toString());
                        if (townId != null) {
                            b.queryParam("townId", townId);
                        }
                        return b.build();
                    })
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<List<HireDriverSubscriptionLedgerRow>>>() {});
            if (response == null || response.getData() == null) {
                return Collections.emptyList();
            }
            return response.getData();
        } catch (RestClientResponseException ex) {
            log.debug("Hire driver ledger rows skipped: {}", ex.getMessage());
            return Collections.emptyList();
        }
    }

    public List<HireDriverAcceptRechargeLedgerRow> listPaidAcceptRechargesForLedger(
            Instant start, Instant endExclusive, UUID townId) {
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<List<HireDriverAcceptRechargeLedgerRow>> response = client.get()
                    .uri(uriBuilder -> {
                        var b = uriBuilder
                                .path("/api/v1/internal/hire-drivers/accept-recharge/ledger-paid")
                                .queryParam("from", start.toString())
                                .queryParam("to", endExclusive.toString());
                        if (townId != null) {
                            b.queryParam("townId", townId);
                        }
                        return b.build();
                    })
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<List<HireDriverAcceptRechargeLedgerRow>>>() {});
            if (response == null || response.getData() == null) {
                return Collections.emptyList();
            }
            return response.getData();
        } catch (RestClientResponseException ex) {
            log.debug("Hire driver accept top-up ledger rows skipped: {}", ex.getMessage());
            return Collections.emptyList();
        }
    }

    public boolean notifyAcceptRechargePaid(Payment payment) {
        if (payment == null || payment.getOrderId() == null || payment.getBuyerId() == null) {
            return false;
        }
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        Map<String, Object> body = new HashMap<>();
        body.put("purchaseId", payment.getOrderId());
        body.put("userId", payment.getBuyerId());
        body.put("paymentId", payment.getId());
        body.put("amount", payment.getAmount() != null ? payment.getAmount() : BigDecimal.ZERO);
        body.put("gatewayPaymentId", payment.getGatewayPaymentId());
        body.put("gatewayOrderId", payment.getGatewayOrderId());
        try {
            client.post()
                    .uri("/api/v1/internal/hire-drivers/accept-recharge/payment-success")
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
            return true;
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404 || ex.getStatusCode().value() == 400) {
                return false;
            }
            log.warn(
                    "Hire driver accept top-up notify failed for orderId={}: {}",
                    payment.getOrderId(),
                    ex.getMessage());
            return false;
        }
    }

    public List<HireDriverSecurityDepositRefundRow> listSecurityDepositRefundRequests(UUID townId) {
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<List<HireDriverSecurityDepositRefundRow>> response = client.get()
                    .uri(uriBuilder -> {
                        var b = uriBuilder.path("/api/v1/internal/hire-drivers/security-deposit/refund-requests");
                        if (townId != null) {
                            b.queryParam("townId", townId);
                        }
                        return b.build();
                    })
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<List<HireDriverSecurityDepositRefundRow>>>() {});
            if (response == null || response.getData() == null) {
                return Collections.emptyList();
            }
            return response.getData();
        } catch (RestClientResponseException ex) {
            log.debug("Hire driver deposit refund list skipped: {}", ex.getMessage());
            return Collections.emptyList();
        }
    }

    public void applySecurityDepositRefundPaid(UUID refundRequestId, UUID settlementId) {
        if (refundRequestId == null || settlementId == null) {
            return;
        }
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        Map<String, Object> body = new HashMap<>();
        body.put("refundRequestId", refundRequestId);
        body.put("settlementId", settlementId);
        client.post()
                .uri("/api/v1/internal/hire-drivers/security-deposit/refund-paid")
                .body(body)
                .retrieve()
                .toBodilessEntity();
    }

    public List<HireDriverSecurityDepositTopUpLedgerRow> listPaidSecurityDepositTopUpsForLedger(
            Instant start, Instant endExclusive, UUID townId) {
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        try {
            ApiResponse<List<HireDriverSecurityDepositTopUpLedgerRow>> response = client.get()
                    .uri(uriBuilder -> {
                        var b = uriBuilder
                                .path("/api/v1/internal/hire-drivers/security-deposit/top-up/ledger-paid")
                                .queryParam("from", start.toString())
                                .queryParam("to", endExclusive.toString());
                        if (townId != null) {
                            b.queryParam("townId", townId);
                        }
                        return b.build();
                    })
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (response == null || response.getData() == null) {
                return Collections.emptyList();
            }
            return response.getData();
        } catch (RestClientResponseException ex) {
            log.debug("Hire driver security deposit top-up ledger rows skipped: {}", ex.getMessage());
            return Collections.emptyList();
        }
    }

    public boolean notifySecurityDepositTopUpPaid(Payment payment) {
        if (payment == null || payment.getOrderId() == null || payment.getBuyerId() == null) {
            return false;
        }
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        Map<String, Object> body = new HashMap<>();
        body.put("purchaseId", payment.getOrderId());
        body.put("userId", payment.getBuyerId());
        body.put("paymentId", payment.getId());
        body.put("amount", payment.getAmount() != null ? payment.getAmount() : BigDecimal.ZERO);
        body.put("gatewayPaymentId", payment.getGatewayPaymentId());
        body.put("gatewayOrderId", payment.getGatewayOrderId());
        try {
            client.post()
                    .uri("/api/v1/internal/hire-drivers/security-deposit/top-up/payment-success")
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
            return true;
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404 || ex.getStatusCode().value() == 400) {
                return false;
            }
            log.warn(
                    "Hire driver security deposit top-up notify failed for orderId={}: {}",
                    payment.getOrderId(),
                    ex.getMessage());
            return false;
        }
    }

    public boolean notifySubscriptionPaid(Payment payment) {
        if (payment == null || payment.getOrderId() == null || payment.getBuyerId() == null) {
            return false;
        }
        RestClient client = restClientBuilder.baseUrl(userServiceProperties.getBaseUrl()).build();
        Map<String, Object> body = new HashMap<>();
        body.put("purchaseId", payment.getOrderId());
        body.put("userId", payment.getBuyerId());
        body.put("paymentId", payment.getId());
        body.put("amount", payment.getAmount() != null ? payment.getAmount() : BigDecimal.ZERO);
        body.put("gatewayPaymentId", payment.getGatewayPaymentId());
        body.put("gatewayOrderId", payment.getGatewayOrderId());
        try {
            client.post()
                    .uri("/api/v1/internal/hire-drivers/subscription/payment-success")
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
            return true;
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == 404 || ex.getStatusCode().value() == 400) {
                return false;
            }
            log.warn("Hire driver subscription notify failed for orderId={}: {}", payment.getOrderId(), ex.getMessage());
            return false;
        }
    }
}