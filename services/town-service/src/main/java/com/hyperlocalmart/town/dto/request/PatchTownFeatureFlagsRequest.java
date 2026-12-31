package com.hyperlocalmart.town.dto.request;

import lombok.Data;

import java.math.BigDecimal;

@Data
public class PatchTownFeatureFlagsRequest {

    private Boolean laundryEnabled;

    private Boolean beautyEnabled;

    private Boolean diagnosticsEnabled;

    private Boolean foodDeliveryEnabled;

    private Boolean driverHireEnabled;

    /** Grocery catalog and cart in this town (default on for existing towns). */
    private Boolean groceryEnabled;

    private BigDecimal diagnosticsPlatformFeeFlat;

    private Boolean diagnosticsCodEnabled;

    private BigDecimal diagnosticsCodSurchargeAmount;

    private Boolean homeServicesEnabled;

    private Boolean homeServicesCodEnabled;

    private Boolean homeServicesUpiEnabled;

    private BigDecimal homeServicesPlatformFeeFlat;

    private BigDecimal homeServicesBookingFeeFlat;

    private BigDecimal homeServicesCodSurchargeAmount;

    private Boolean servicesFreeCancelBeforeTravel;

    private Boolean homeServicesHubWalkInEnabled;

    private Boolean homeServicesFemaleHelperEnabled;

    private Boolean hubTechnicianRosterEnabled;

    private BigDecimal instaAssistBuyerCommissionPercent;

    private BigDecimal instaAssistLabourCommissionPercent;
}
