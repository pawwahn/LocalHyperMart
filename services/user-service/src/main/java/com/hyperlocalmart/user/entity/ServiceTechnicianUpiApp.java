package com.hyperlocalmart.user.entity;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

public enum ServiceTechnicianUpiApp {
    PAYTM,
    GPAY,
    PHONEPE;

    public static List<String> normalizeDistinct(List<String> raw) {
        if (raw == null || raw.isEmpty()) {
            return new ArrayList<>();
        }
        Set<String> out = new LinkedHashSet<>();
        for (String code : raw) {
            if (code == null || code.isBlank()) {
                continue;
            }
            String normalized = code.trim().toUpperCase().replace(" ", "").replace("_", "");
            if ("GOOGLEPAY".equals(normalized) || "GOOGLE".equals(normalized)) {
                normalized = "GPAY";
            }
            try {
                valueOf(normalized);
            } catch (IllegalArgumentException ex) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Unknown UPI app: " + code);
            }
            out.add(normalized);
        }
        return new ArrayList<>(out);
    }
}
