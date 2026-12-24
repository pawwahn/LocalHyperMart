package com.hyperlocalmart.order.dto.homeservice;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class HomeServiceOtpRequest {
    @NotBlank
    private String otp;
}