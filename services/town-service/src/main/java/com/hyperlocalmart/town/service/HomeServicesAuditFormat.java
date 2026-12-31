package com.hyperlocalmart.town.service;

import com.hyperlocalmart.town.entity.PlatformHomeServicesSettings;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** Field-level old → new lines for home-service catalog and settings history. */
final class HomeServicesAuditFormat {

    private HomeServicesAuditFormat() {}

    static List<String> catalogChangeLines(Map<String, Object> before, Map<String, Object> after) {
        Map<String, Row> left = flatten(before);
        Map<String, Row> right = flatten(after);
        boolean townScope = townScope(before) || townScope(after);
        List<String> lines = new ArrayList<>();
        LinkedHashMap<String, Row> codes = new LinkedHashMap<>();
        left.forEach(codes::put);
        right.forEach(codes::put);
        for (String code : codes.keySet()) {
            Row a = left.get(code);
            Row b = right.get(code);
            if (a == null && b != null) {
                lines.add(b.name + ": — → Added " + addedValue(b, townScope));
                continue;
            }
            if (a != null && b == null) {
                lines.add(a.name + ": " + currentValue(a, townScope) + " → Removed");
                continue;
            }
            if (a == null) {
                continue;
            }
            String label = b.name.isBlank() ? a.name : b.name;
            if (!Objects.equals(a.name, b.name)) {
                lines.add(label + " name: " + dash(a.name) + " → " + dash(b.name));
            }
            if (a.hasPrice || b.hasPrice) {
                String oldMoney = money(a.price);
                String newMoney = money(b.price);
                if (!oldMoney.equals(newMoney)) {
                    lines.add(label + " price: " + priceLabel(a, townScope) + " → " + priceLabel(b, townScope));
                }
            }
            if (a.enabled != b.enabled) {
                lines.add(label + ": " + onOff(a.enabled) + " → " + onOff(b.enabled));
            }
            if (a.durationMinutes != null || b.durationMinutes != null) {
                String oldDur = durationLabel(a.durationMinutes);
                String newDur = durationLabel(b.durationMinutes);
                if (!oldDur.equals(newDur)) {
                    lines.add(label + " duration: " + oldDur + " → " + newDur);
                }
            }
        }
        return lines;
    }

    static List<String> settingsChangeLines(Map<String, Object> before, Map<String, Object> after) {
        Map<String, Object> left = before == null ? Map.of() : before;
        Map<String, Object> right = after == null ? Map.of() : after;
        List<String> lines = new ArrayList<>();
        addBool(lines, "Master enabled", left.get("homeServicesMasterEnabled"), right.get("homeServicesMasterEnabled"));
        addBool(lines, "COD by default", left.get("servicesCodEnabled"), right.get("servicesCodEnabled"));
        addBool(lines, "UPI by default", left.get("servicesUpiEnabled"), right.get("servicesUpiEnabled"));
        addMoney(lines, "Platform fee", left.get("servicesPlatformFeeFlat"), right.get("servicesPlatformFeeFlat"));
        addMoney(lines, "Booking fee", left.get("servicesBookingFeeFlat"), right.get("servicesBookingFeeFlat"));
        addMoney(lines, "COD surcharge", left.get("servicesCodSurchargeAmount"), right.get("servicesCodSurchargeAmount"));
        addBool(lines, "Free cancel", left.get("servicesFreeCancelBeforeTravel"), right.get("servicesFreeCancelBeforeTravel"));
        addBool(lines, "Hub walk-in", left.get("hubWalkInEnabled"), right.get("hubWalkInEnabled"));
        addBool(lines, "Female helper", left.get("femaleHelperEnabled"), right.get("femaleHelperEnabled"));
        addText(lines, "Warranty days", left.get("warrantyDays"), right.get("warrantyDays"));
        addPercent(lines, "Labour commission", left.get("labourCommissionPercent"), right.get("labourCommissionPercent"));
        addPercent(
                lines,
                "InstaAssist booker commission",
                left.get("instaAssistBuyerCommissionPercent"),
                right.get("instaAssistBuyerCommissionPercent"));
        addPercent(
                lines,
                "InstaAssist helper commission",
                left.get("instaAssistLabourCommissionPercent"),
                right.get("instaAssistLabourCommissionPercent"));
        addBool(lines, "Hub can approve technicians", left.get("hubTechnicianApprovalEnabled"), right.get("hubTechnicianApprovalEnabled"));
        addText(lines, "Invite ring minutes", left.get("inviteRingMinutes"), right.get("inviteRingMinutes"));
        return lines;
    }

    static Map<String, Object> compactCatalog(Map<String, Object> catalog) {
        Map<String, Object> out = new LinkedHashMap<>();
        Object townId = catalog == null ? null : catalog.get("townId");
        out.put("townId", townId);
        Map<String, Object> rows = new LinkedHashMap<>();
        flatten(catalog).forEach((code, row) -> rows.put(code, row.toMap()));
        out.put("rows", rows);
        return out;
    }

    static Map<String, Object> settingsSnapshot(PlatformHomeServicesSettings row) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (row == null) {
            return out;
        }
        out.put("homeServicesMasterEnabled", row.isHomeServicesMasterEnabled());
        out.put("servicesCodEnabled", row.isServicesCodEnabled());
        out.put("servicesUpiEnabled", row.isServicesUpiEnabled());
        out.put("servicesPlatformFeeFlat", row.getServicesPlatformFeeFlat());
        out.put("servicesBookingFeeFlat", row.getServicesBookingFeeFlat());
        out.put("servicesCodSurchargeAmount", row.getServicesCodSurchargeAmount());
        out.put("servicesFreeCancelBeforeTravel", row.isServicesFreeCancelBeforeTravel());
        out.put("hubWalkInEnabled", row.isHubWalkInEnabled());
        out.put("femaleHelperEnabled", row.isFemaleHelperEnabled());
        out.put("warrantyDays", row.getWarrantyDays());
        out.put("labourCommissionPercent", row.getLabourCommissionPercent());
        out.put("instaAssistBuyerCommissionPercent", row.getInstaAssistBuyerCommissionPercent());
        out.put("instaAssistLabourCommissionPercent", row.getInstaAssistLabourCommissionPercent());
        out.put("hubTechnicianApprovalEnabled", row.isHubTechnicianApprovalEnabled());
        out.put("inviteRingMinutes", row.getInviteRingMinutes());
        return out;
    }

    static String summary(List<String> lines) {
        if (lines == null || lines.isEmpty()) {
            return "Home service updated";
        }
        if (lines.size() == 1) {
            return trim(lines.getFirst(), 500);
        }
        return trim(lines.size() + " home services updated: " + String.join("; ", lines), 500);
    }

    private static Map<String, Row> flatten(Map<String, Object> catalog) {
        Map<String, Row> out = new LinkedHashMap<>();
        if (catalog == null) {
            return out;
        }
        Object storedRows = catalog.get("rows");
        if (storedRows instanceof Map<?, ?> map && !catalog.containsKey("categories")) {
            map.forEach((key, value) -> {
                if (key != null && value instanceof Map<?, ?> row) {
                    out.put(String.valueOf(key), Row.fromMap(cast(row)));
                }
            });
            return out;
        }
        for (Map<String, Object> category : listOfMaps(catalog.get("categories"))) {
            String catCode = text(category.get("code"));
            if (!catCode.isBlank()) {
                out.put(catCode, Row.category(category));
            }
            for (Map<String, Object> job : listOfMaps(category.get("subJobs"))) {
                String jobCode = text(job.get("code"));
                if (!jobCode.isBlank()) {
                    out.put(jobCode, Row.job(job));
                }
                for (Map<String, Object> option : listOfMaps(job.get("options"))) {
                    String optionCode = text(option.get("code"));
                    if (!optionCode.isBlank()) {
                        out.put(optionCode, Row.priced(option, "price"));
                    }
                }
                for (Map<String, Object> line : listOfMaps(job.get("rateCard"))) {
                    String lineCode = text(line.get("code"));
                    if (!lineCode.isBlank()) {
                        out.put(lineCode, Row.priced(line, "price"));
                    }
                }
            }
        }
        return out;
    }

    private static boolean townScope(Map<String, Object> catalog) {
        return catalog != null && catalog.get("townId") != null && !String.valueOf(catalog.get("townId")).isBlank();
    }

    private static String addedValue(Row row, boolean townScope) {
        if (!row.hasPrice) {
            return onOff(row.enabled);
        }
        return priceLabel(row, townScope) + " · " + onOff(row.enabled);
    }

    private static String currentValue(Row row, boolean townScope) {
        if (!row.hasPrice) {
            return onOff(row.enabled);
        }
        return priceLabel(row, townScope) + " · " + onOff(row.enabled);
    }

    private static String priceLabel(Row row, boolean townScope) {
        String money = money(row.price);
        if (!townScope) {
            return money;
        }
        if ("TOWN_OVERRIDE".equals(row.priceSource)) {
            return "Town " + money;
        }
        return "Starter " + money;
    }

    private static void addBool(List<String> lines, String label, Object before, Object after) {
        boolean left = bool(before);
        boolean right = bool(after);
        if (left != right) {
            lines.add(label + ": " + onOff(left) + " → " + onOff(right));
        }
    }

    private static void addMoney(List<String> lines, String label, Object before, Object after) {
        String left = money(before);
        String right = money(after);
        if (!left.equals(right)) {
            lines.add(label + ": " + left + " → " + right);
        }
    }

    private static void addPercent(List<String> lines, String label, Object before, Object after) {
        String left = percent(before);
        String right = percent(after);
        if (!left.equals(right)) {
            lines.add(label + ": " + left + " → " + right);
        }
    }

    private static void addText(List<String> lines, String label, Object before, Object after) {
        String left = dash(before == null ? "" : String.valueOf(before).trim());
        String right = dash(after == null ? "" : String.valueOf(after).trim());
        if (!left.equals(right)) {
            lines.add(label + ": " + left + " → " + right);
        }
    }

    private static String money(Object value) {
        BigDecimal amount = decimal(value);
        if (amount.stripTrailingZeros().scale() <= 0) {
            return "₹" + amount.setScale(0, RoundingMode.HALF_UP).toPlainString();
        }
        return "₹" + amount.setScale(2, RoundingMode.HALF_UP).toPlainString();
    }

    private static String percent(Object value) {
        BigDecimal amount = decimal(value);
        if (amount.stripTrailingZeros().scale() <= 0) {
            return amount.setScale(0, RoundingMode.HALF_UP).toPlainString() + "%";
        }
        return amount.stripTrailingZeros().toPlainString() + "%";
    }

    private static String durationLabel(Integer minutes) {
        return minutes == null ? "—" : minutes + " min";
    }

    private static String onOff(boolean value) {
        return value ? "On" : "Off";
    }

    private static String dash(String value) {
        return value == null || value.isBlank() ? "—" : value;
    }

    private static String trim(String value, int max) {
        if (value == null) {
            return null;
        }
        return value.length() <= max ? value : value.substring(0, max);
    }

    private static BigDecimal decimal(Object value) {
        if (value instanceof BigDecimal decimal) {
            return decimal;
        }
        if (value instanceof Number number) {
            return BigDecimal.valueOf(number.doubleValue());
        }
        if (value == null) {
            return BigDecimal.ZERO;
        }
        try {
            return new BigDecimal(String.valueOf(value));
        } catch (NumberFormatException ex) {
            return BigDecimal.ZERO;
        }
    }

    private static boolean bool(Object value) {
        if (value instanceof Boolean b) {
            return b;
        }
        return value != null && Boolean.parseBoolean(String.valueOf(value));
    }

    private static String text(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> listOfMaps(Object raw) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (raw instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof Map<?, ?> map) {
                    out.add((Map<String, Object>) map);
                }
            }
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> cast(Map<?, ?> map) {
        return (Map<String, Object>) map;
    }

    private record Row(
            String name,
            boolean enabled,
            boolean hasPrice,
            BigDecimal price,
            String priceSource,
            Integer durationMinutes) {

        static Row category(Map<String, Object> row) {
            return new Row(text(row.get("name")), boolDefault(row.get("enabled"), true), false, null, "", null);
        }

        static Row job(Map<String, Object> row) {
            return new Row(
                    text(row.get("name")),
                    boolDefault(row.get("enabled"), true),
                    true,
                    decimal(row.get("defaultPrice")),
                    text(row.get("priceSource")),
                    intOrNull(row.get("durationMinutes")));
        }

        static Row priced(Map<String, Object> row, String priceField) {
            return new Row(
                    text(row.get("name")),
                    boolDefault(row.get("enabled"), true),
                    true,
                    decimal(row.get(priceField)),
                    text(row.get("priceSource")),
                    null);
        }

        static Row fromMap(Map<String, Object> row) {
            return new Row(
                    text(row.get("name")),
                    boolDefault(row.get("enabled"), true),
                    boolDefault(row.get("hasPrice"), false),
                    row.get("price") == null ? null : decimal(row.get("price")),
                    text(row.get("priceSource")),
                    intOrNull(row.get("durationMinutes")));
        }

        Map<String, Object> toMap() {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("name", name);
            out.put("enabled", enabled);
            out.put("hasPrice", hasPrice);
            if (hasPrice) {
                out.put("price", price);
                out.put("priceSource", priceSource);
            }
            if (durationMinutes != null) {
                out.put("durationMinutes", durationMinutes);
            }
            return out;
        }

        private static boolean boolDefault(Object value, boolean fallback) {
            if (value instanceof Boolean b) {
                return b;
            }
            if (value == null) {
                return fallback;
            }
            return Boolean.parseBoolean(String.valueOf(value));
        }

        private static Integer intOrNull(Object value) {
            if (value instanceof Number number) {
                return number.intValue();
            }
            if (value == null || String.valueOf(value).isBlank()) {
                return null;
            }
            try {
                return Integer.parseInt(String.valueOf(value));
            } catch (NumberFormatException ex) {
                return null;
            }
        }
    }
}
