package com.hyperlocalmart.user.client;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.config.PaymentServiceProperties;
import lombok.Builder;
import lombok.RequiredArgsConstructor;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

@Component
@RequiredArgsConstructor
public class PaymentInitiateClient {

    private final RestClient.Builder restClientBuilder;
    private final PaymentServiceProperties paymentServiceProperties;

    public InitiateResult initiate(
            UUID buyerId,
            UUID orderId,
            UUID townId,
            String gateway,
            String idempotencyKey,
            String buyerPhone,
            BigDecimal amount,
            String orderNumber) {
        RestClient client = restClientBuilder.baseUrl(paymentServiceProperties.getBaseUrl()).build();
        Map<String, Object> body = new HashMap<>();
        body.put("orderId", orderId);
        body.put("townId", townId);
        body.put("gateway", gateway != null ? gateway : "RAZORPAY");
        if (buyerPhone != null && !buyerPhone.isBlank()) {
            body.put("buyerPhone", buyerPhone);
        }
        body.put("amount", amount);
        body.put("orderNumber", orderNumber);
        body.put("orderStatus", "PAYMENT_PENDING");
        body.put("paymentMethod", "ONLINE");
        try {
            ApiResponse<InitiateResult> response = client.post()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/internal/payments/initiate")
                            .queryParam("buyerId", buyerId)
                            .build())
                    .header("Idempotency-Key", idempotencyKey != null ? idempotencyKey : UUID.randomUUID().toString())
                    .body(body)
                    .retrieve()
                    .body(new ParameterizedTypeReference<ApiResponse<InitiateResult>>() {});
            if (response == null || response.getData() == null) {
                throw new BusinessException(ErrorCode.CONFLICT, "Could not start online payment");
            }
            return response.getData();
        } catch (ResourceAccessException ex) {
            throw new BusinessException(ErrorCode.CONFLICT, "Payment service is busy. Try again shortly.");
        } catch (RestClientResponseException ex) {
            throw new BusinessException(ErrorCode.CONFLICT, "Could not start online payment");
        }
    }

    @Builder
    public record InitiateResult(
            UUID paymentId,
            UUID orderId,
            String status,
            String upiIntent,
            String qrPayload,
            GatewayCheckout checkout) {
    }

    @Builder
    public record GatewayCheckout(
            String gateway,
            String keyId,
            String gatewayOrderId,
            String paymentSessionId,
            String redirectUrl) {
    }
}