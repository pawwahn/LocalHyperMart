package com.hyperlocalmart.payment.dto.request;

import com.hyperlocalmart.payment.entity.PaymentGateway;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.math.BigDecimal;
import java.util.UUID;

@Data
public class WalletLoadRequest {

    @NotNull
    private UUID townId;

    @NotNull
    private BigDecimal amount;

    private PaymentGateway gateway;
}