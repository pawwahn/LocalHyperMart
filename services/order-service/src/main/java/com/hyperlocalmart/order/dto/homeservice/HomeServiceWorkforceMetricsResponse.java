package com.hyperlocalmart.order.dto.homeservice;

import lombok.Builder;
import lombok.Value;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Value
@Builder
public class HomeServiceWorkforceMetricsResponse {

    LocalDate from;
    LocalDate to;
    Summary summary;
    List<Row> rows;

    @Value
    @Builder
    public static class Summary {
        long completedInRange;
        long instaAssistCompletedInRange;
        long applianceCompletedInRange;
    }

    @Value
    @Builder
    public static class Row {
        UUID technicianUserId;
        long completedInRange;
        long instaAssistCompletedInRange;
        long applianceCompletedInRange;
        long lifetimeCompleted;
    }
}