package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class HireDriverSubscriptionPurchaseRequest {

    /** MONTHLY or YEARLY */
    @NotBlank
    private String plan;

    @NotBlank
    private String paymentGateway;
}