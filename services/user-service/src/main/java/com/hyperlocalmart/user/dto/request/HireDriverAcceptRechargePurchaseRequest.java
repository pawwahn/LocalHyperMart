package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.util.UUID;

@Data
public class HireDriverAcceptRechargePurchaseRequest {

    @NotNull
    private UUID planId;

    @NotBlank
    private String paymentGateway;
}