package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class HireDriverPerRideFeeAckRequest {

    /** MONTHLY or YEARLY — must match the subscription plan about to be paid. */
    @NotBlank
    private String plan;
}