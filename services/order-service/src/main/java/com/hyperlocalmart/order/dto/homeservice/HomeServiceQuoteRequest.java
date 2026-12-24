package com.hyperlocalmart.order.dto.homeservice;

import jakarta.validation.constraints.NotEmpty;
import lombok.Data;

import java.math.BigDecimal;
import java.util.List;

@Data
public class HomeServiceQuoteRequest {

    @NotEmpty
    private List<Line> lines;

    @Data
    public static class Line {
        /** LABOUR or PARTS */
        private String lineType;
        private String code;
        private String description;
        private BigDecimal amount;
        private boolean customerSupplied;
    }
}
