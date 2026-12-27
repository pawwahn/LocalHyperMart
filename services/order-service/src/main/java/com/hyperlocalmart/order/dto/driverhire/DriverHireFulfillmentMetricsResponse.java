package com.hyperlocalmart.order.dto.driverhire;

import lombok.Builder;
import lombok.Value;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Value
@Builder
public class DriverHireFulfillmentMetricsResponse {

    LocalDate from;
    LocalDate to;
    Summary summary;
    List<Row> rows;

    @Value
    @Builder
    public static class Summary {
        long completedInRange;
        long driversWithTripsInRange;
    }

    @Value
    @Builder
    public static class Row {
        UUID driverUserId;
        long completedInRange;
        long lifetimeCompleted;
    }
}