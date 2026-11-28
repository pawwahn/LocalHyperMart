package com.hyperlocalmart.order.dto.driverhire;

import jakarta.validation.constraints.NotEmpty;
import lombok.Data;

import java.util.List;
import java.util.UUID;

@Data
public class DriverHireInviteMoreRequest {
    @NotEmpty
    private List<UUID> driverUserIds;
}