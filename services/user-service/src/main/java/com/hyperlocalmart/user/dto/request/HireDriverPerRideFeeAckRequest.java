package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class HireDriverPerRideFeeAckRequest {

    /** MONTHLY, YEARLY, or accept top-up plan UUID — must match the plan about to be paid. */
    @NotBlank
    private String plan;
}