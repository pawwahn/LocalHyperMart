package com.hyperlocalmart.order.dto.driverhire;

import jakarta.validation.constraints.AssertTrue;
import lombok.Data;

@Data
public class DriverHireAcceptRequest {

    @AssertTrue(message = "You must accept the no-show penalty terms before accepting this trip")
    private boolean noShowPenaltyAcknowledged;
}