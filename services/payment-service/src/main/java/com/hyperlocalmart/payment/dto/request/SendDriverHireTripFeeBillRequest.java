package com.hyperlocalmart.payment.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.time.LocalDate;
import java.util.UUID;

@Data
public class SendDriverHireTripFeeBillRequest {

    @NotNull
    private UUID townId;

    @NotNull
    private UUID driverUserId;

    private String driverName;

    @NotNull
    private LocalDate periodStart;

    @NotNull
    private LocalDate periodEnd;
}