package com.hyperlocalmart.town.dto.response;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;

@Data
@Builder
public class TownGeoPointResponse {
    private String displayName;
    private BigDecimal latitude;
    private BigDecimal longitude;
}