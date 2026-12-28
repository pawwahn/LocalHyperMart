package com.hyperlocalmart.town.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.town.dto.DriverHireAcceptRechargePlan;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

final class DriverHireAcceptRechargePlanSupport {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private DriverHireAcceptRechargePlanSupport() {}

    static List<DriverHireAcceptRechargePlan> defaultPlatformPlans() {
        return List.of(
                plan(
                        UUID.fromString("00000000-0000-4000-8000-000000000001"),
                        "Starter",
                        new BigDecimal("300"),
                        6,
                        1,
                        true),
                plan(
                        UUID.fromString("00000000-0000-4000-8000-000000000002"),
                        "Regular",
                        new BigDecimal("500"),
                        12,
                        2,
                        true));
    }

    static List<DriverHireAcceptRechargePlan> normalizeForSave(
            List<DriverHireAcceptRechargePlan> raw, boolean requireAtLeastOneActive) {
        if (raw == null || raw.isEmpty()) {
            if (requireAtLeastOneActive) {
                throw new BusinessException(
                        ErrorCode.VALIDATION_ERROR, "Add at least one active top-up plan");
            }
            return List.of();
        }
        List<DriverHireAcceptRechargePlan> out = new ArrayList<>();
        int fallbackOrder = 0;
        for (DriverHireAcceptRechargePlan row : raw) {
            if (row == null) {
                continue;
            }
            BigDecimal amount = row.getAmountInr();
            if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
                continue;
            }
            Integer credits = row.getAcceptCredits();
            if (credits == null || credits < 1) {
                continue;
            }
            UUID id = row.getId() != null ? row.getId() : UUID.randomUUID();
            int sort = row.getSortOrder() != null ? row.getSortOrder() : ++fallbackOrder;
            boolean active = row.getActive() == null || Boolean.TRUE.equals(row.getActive());
            String label = row.getLabel() != null ? row.getLabel().trim() : "";
            out.add(plan(
                    id,
                    label.isEmpty() ? null : label,
                    amount.setScale(2, RoundingMode.HALF_UP),
                    credits,
                    sort,
                    active));
        }
        if (requireAtLeastOneActive && out.stream().noneMatch(p -> Boolean.TRUE.equals(p.getActive()))) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR, "At least one top-up plan must be active");
        }
        out.sort(Comparator.comparingInt(p -> p.getSortOrder() != null ? p.getSortOrder() : 0));
        return List.copyOf(out);
    }

    static List<DriverHireAcceptRechargePlan> activeSorted(List<DriverHireAcceptRechargePlan> plans) {
        if (plans == null || plans.isEmpty()) {
            return List.of();
        }
        return plans.stream()
                .filter(p -> p != null && Boolean.TRUE.equals(p.getActive()))
                .sorted(Comparator.comparingInt(p -> p.getSortOrder() != null ? p.getSortOrder() : 0))
                .toList();
    }

    static List<DriverHireAcceptRechargePlan> fromConfigValue(Object raw) {
        if (raw == null) {
            return List.of();
        }
        try {
            if (raw instanceof List<?> list) {
                List<DriverHireAcceptRechargePlan> parsed = new ArrayList<>();
                for (Object item : list) {
                    if (item instanceof Map<?, ?> map) {
                        parsed.add(mapToPlan(castMap(map)));
                    }
                }
                return normalizeForSave(parsed, false);
            }
            List<DriverHireAcceptRechargePlan> converted =
                    MAPPER.convertValue(raw, new TypeReference<List<DriverHireAcceptRechargePlan>>() {});
            return normalizeForSave(converted, false);
        } catch (RuntimeException ex) {
            return List.of();
        }
    }

    static List<Map<String, Object>> toConfigMaps(List<DriverHireAcceptRechargePlan> plans) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (DriverHireAcceptRechargePlan p : plans) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", p.getId().toString());
            if (p.getLabel() != null && !p.getLabel().isBlank()) {
                m.put("label", p.getLabel());
            }
            m.put("amountInr", p.getAmountInr());
            m.put("acceptCredits", p.getAcceptCredits());
            m.put("sortOrder", p.getSortOrder());
            m.put("active", p.getActive());
            out.add(m);
        }
        return out;
    }

    static boolean readUsePlatformDefault(Map<String, Object> value) {
        if (value == null) {
            return true;
        }
        Object raw = value.get("driverHireAcceptRechargePlansUsePlatformDefault");
        if (raw == null) {
            return true;
        }
        if (raw instanceof Boolean b) {
            return b;
        }
        return Boolean.parseBoolean(String.valueOf(raw));
    }

    private static DriverHireAcceptRechargePlan plan(
            UUID id, String label, BigDecimal amount, int credits, int sort, boolean active) {
        return DriverHireAcceptRechargePlan.builder()
                .id(id)
                .label(label)
                .amountInr(amount)
                .acceptCredits(credits)
                .sortOrder(sort)
                .active(active)
                .build();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> castMap(Map<?, ?> map) {
        Map<String, Object> out = new LinkedHashMap<>();
        map.forEach((k, v) -> out.put(String.valueOf(k), v));
        return out;
    }

    private static DriverHireAcceptRechargePlan mapToPlan(Map<String, Object> map) {
        UUID id = null;
        Object idRaw = map.get("id");
        if (idRaw != null) {
            try {
                id = UUID.fromString(String.valueOf(idRaw));
            } catch (IllegalArgumentException ignored) {
                id = UUID.randomUUID();
            }
        }
        BigDecimal amount = toMoney(map.get("amountInr"));
        Integer credits = toInt(map.get("acceptCredits"));
        return DriverHireAcceptRechargePlan.builder()
                .id(id)
                .label(map.get("label") != null ? String.valueOf(map.get("label")) : null)
                .amountInr(amount)
                .acceptCredits(credits)
                .sortOrder(toInt(map.get("sortOrder")))
                .active(map.get("active") == null || Boolean.parseBoolean(String.valueOf(map.get("active"))))
                .build();
    }

    private static BigDecimal toMoney(Object raw) {
        if (raw == null) {
            return null;
        }
        try {
            return new BigDecimal(String.valueOf(raw)).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static Integer toInt(Object raw) {
        if (raw == null) {
            return null;
        }
        try {
            return Integer.parseInt(String.valueOf(raw));
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}