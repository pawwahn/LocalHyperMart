package com.hyperlocalmart.payment.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class AnnulDuplicateShopPayoutRequest {

    @NotBlank
    @Size(max = 500)
    private String reason;
}