package com.hyperlocalmart.user.entity;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

public enum ServiceTechnicianSkill {
    INSTA_ASSIST,
    AC,
    REFRIGERATOR,
    WASHING_MACHINE,
    TV;

    public static List<String> normalizeDistinct(List<String> raw) {
        if (raw == null || raw.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "At least one skill is required");
        }
        Set<String> out = new LinkedHashSet<>();
        for (String code : raw) {
            if (code == null || code.isBlank()) {
                continue;
            }
            String normalized = code.trim().toUpperCase();
            try {
                valueOf(normalized);
            } catch (IllegalArgumentException ex) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Unknown skill: " + code);
            }
            out.add(normalized);
        }
        if (out.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "At least one skill is required");
        }
        return new ArrayList<>(out);
    }
}