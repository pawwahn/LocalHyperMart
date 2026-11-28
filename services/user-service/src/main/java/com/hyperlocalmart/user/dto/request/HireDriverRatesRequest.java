package com.hyperlocalmart.user.dto.request;

import com.fasterxml.jackson.annotation.JsonAlias;
import jakarta.validation.constraints.DecimalMin;
import lombok.Data;

import java.math.BigDecimal;

@Data
public class HireDriverRatesRequest {

    @DecimalMin("0.0")
    @JsonAlias("rate_per_day")
    private BigDecimal ratePerDay;

    @DecimalMin("0.0")
    @JsonAlias("rate_per_hour")
    private BigDecimal ratePerHour;

    @DecimalMin("0.0")
    @JsonAlias("rate_per_6_hours")
    private BigDecimal ratePer6Hours;

    @DecimalMin("0.0")
    @JsonAlias("rate_per_12_hours")
    private BigDecimal ratePer12Hours;

    @DecimalMin("0.0")
    @JsonAlias("rate_night_stay_per_day")
    private BigDecimal rateNightStayPerDay;

    @DecimalMin("0.0")
    @JsonAlias("rate_night_per_hour")
    private BigDecimal rateNightPerHour;

    @DecimalMin("0.0")
    @JsonAlias("service_charge")
    private BigDecimal serviceCharge;

    @DecimalMin(value = "0.0", inclusive = true)
    @JsonAlias("experience_years")
    private BigDecimal experienceYears;

    private String experienceNotes;

    @JsonAlias("halting_available")
    private Boolean haltingAvailable;
}