package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Value;

import java.util.UUID;

@Value
@Builder
public class ServiceTechnicianRegisterOtpVerifyResponse {
    UUID registerChallengeId;
    long validForMinutes;
}