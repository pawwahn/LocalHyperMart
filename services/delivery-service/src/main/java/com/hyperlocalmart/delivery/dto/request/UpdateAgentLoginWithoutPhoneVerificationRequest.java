package com.hyperlocalmart.delivery.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class UpdateAgentLoginWithoutPhoneVerificationRequest {

    @NotNull
    private Boolean enabled;
}