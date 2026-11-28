package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Data;

import java.util.UUID;

@Data
@Builder
public class LoginFlowResponse {

    public enum Step {
        COMPLETE,
        OTP_REQUIRED,
        ACTIVATION_REQUIRED
    }

    private Step step;
    private AuthResponse auth;
    private UUID loginChallengeId;
    private Long otpExpiresInSeconds;
    private String message;
}