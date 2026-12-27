package com.hyperlocalmart.order.dto.driverhire;

import com.hyperlocalmart.order.client.HireDriverClient.HireDriverCard;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

@Data
@Builder
public class DriverHireAvailableDriversResponse {
    @Builder.Default
    private List<HireDriverCard> drivers = new ArrayList<>();
    private BigDecimal searchRadiusKm;
    private BigDecimal ringStepKm;
    private BigDecimal maxSearchRadiusKm;
    private boolean canExpandSearch;
    private Double anchorLatitude;
    private Double anchorLongitude;
}