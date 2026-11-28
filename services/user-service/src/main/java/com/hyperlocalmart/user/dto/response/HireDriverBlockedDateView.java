package com.hyperlocalmart.user.dto.response;

import lombok.Builder;
import lombok.Data;

import java.time.LocalDate;
import java.util.UUID;

@Data
@Builder
public class HireDriverBlockedDateView {
    private LocalDate date;
    /** MANUAL or BOOKING */
    private String source;
    private UUID bookingOrderId;
}