package com.hyperlocalmart.town.dto.response;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.util.UUID;

@Data
@Builder
public class TownDriverHireGeoRowResponse {
    private UUID townId;
    private String displayName;
    private BigDecimal latitude;
    private BigDecimal longitude;
    private boolean driverHireEnabled;
}