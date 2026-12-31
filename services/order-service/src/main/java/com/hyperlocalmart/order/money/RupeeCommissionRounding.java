package com.hyperlocalmart.order.money;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Whole-rupee commission: fractional part ≥ ₹0.50 rounds up, otherwise down. */
public final class RupeeCommissionRounding {

    private RupeeCommissionRounding() {}

    public static BigDecimal percentOf(BigDecimal base, BigDecimal percent) {
        if (base == null || percent == null || base.signum() <= 0 || percent.signum() <= 0) {
            return BigDecimal.ZERO.setScale(0, RoundingMode.UNNECESSARY);
        }
        BigDecimal raw = base.multiply(percent).divide(new BigDecimal("100"), 4, RoundingMode.HALF_UP);
        return roundHalfRupee(raw);
    }

    public static BigDecimal roundHalfRupee(BigDecimal raw) {
        if (raw == null) {
            return BigDecimal.ZERO;
        }
        BigDecimal scaled = raw.setScale(2, RoundingMode.HALF_UP);
        BigDecimal floor = scaled.setScale(0, RoundingMode.FLOOR);
        BigDecimal fraction = scaled.subtract(floor);
        if (fraction.compareTo(new BigDecimal("0.50")) >= 0) {
            return scaled.setScale(0, RoundingMode.CEILING);
        }
        return floor;
    }
}