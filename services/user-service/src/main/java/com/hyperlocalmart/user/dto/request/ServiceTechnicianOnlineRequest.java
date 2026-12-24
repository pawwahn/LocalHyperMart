package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class ServiceTechnicianOnlineRequest {

    @NotNull
    private Boolean online;
}