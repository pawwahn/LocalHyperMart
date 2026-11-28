package com.hyperlocalmart.order.dto.driverhire;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class DriverHireTripOtpRequest {
    @NotBlank
    private String otp;
}