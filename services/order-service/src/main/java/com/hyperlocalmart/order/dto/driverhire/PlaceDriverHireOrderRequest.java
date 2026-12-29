package com.hyperlocalmart.order.dto.driverhire;

import com.hyperlocalmart.order.driverhire.DriverHireTripType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Data
public class PlaceDriverHireOrderRequest {

    @NotNull
    private UUID townId;

    @NotBlank
    private String pickupText;

    @NotBlank
    private String dropText;

    /** {@link DriverHireTripType#ONE_WAY} or {@link DriverHireTripType#ROUND_TRIP}; defaults to round trip when omitted. */
    private DriverHireTripType tripType;

    @NotNull
    private Instant tripStartAt;

    private Instant tripEndAt;
    private Instant returnAt;

    @NotEmpty
    private List<UUID> driverUserIds;

    private String paymentGateway;

    /** Apply available KoyaKart wallet balance toward the booking fee before online pay. */
    private Boolean useWallet;

    /** Cumulative search radius (km) used to validate invited drivers. */
    private java.math.BigDecimal searchRadiusKm;

    private Double searchLatitude;

    private Double searchLongitude;

    private Double pickupLatitude;

    private Double pickupLongitude;

    private Double dropLatitude;

    private Double dropLongitude;

    /** Required when server flags schedule risk on this booking. */
    private Boolean scheduleRiskAcknowledged;
}