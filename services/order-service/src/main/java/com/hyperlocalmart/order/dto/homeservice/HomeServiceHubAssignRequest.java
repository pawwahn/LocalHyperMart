package com.hyperlocalmart.order.dto.homeservice;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.util.UUID;

@Data
public class HomeServiceHubAssignRequest {

    @NotNull
    private UUID technicianUserId;

    private String technicianDisplayName;
}
