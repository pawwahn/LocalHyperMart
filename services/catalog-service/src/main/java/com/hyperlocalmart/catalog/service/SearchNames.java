package com.hyperlocalmart.catalog.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** Comma-separated alternate names used only for search. */
public final class SearchNames {

    public static final int MAX_LENGTH = 500;

    private static final Pattern BLINKIT_REF_PREFIX =
            Pattern.compile("blinkit\\s*:", Pattern.CASE_INSENSITIVE);
    private static final Pattern BLINKIT_IMPORT_LABEL =
            Pattern.compile("blinkit\\s+import", Pattern.CASE_INSENSITIVE);

    private SearchNames() {
    }

    /** Removes third-party grocery brand strings from text shown in product UI and audits. */
    public static String scrubCompetitorBranding(String raw) {
        if (raw == null || raw.isBlank()) {
            return raw;
        }
        String s = BLINKIT_REF_PREFIX.matcher(raw).replaceAll("ext:");
        return BLINKIT_IMPORT_LABEL.matcher(s).replaceAll("External catalog import");
    }

    /**
     * Trims, drops blanks, and keeps the first spelling of each name.
     * Blank input clears the field. Throws when the stored value would exceed {@link #MAX_LENGTH}.
     */
    public static String normalize(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        Map<String, String> unique = new LinkedHashMap<>();
        for (String part : raw.split(",")) {
            String trimmed = scrubCompetitorBranding(part.trim().replaceAll("\\s+", " "));
            if (trimmed.isEmpty()) {
                continue;
            }
            unique.putIfAbsent(trimmed.toLowerCase(Locale.ROOT), trimmed);
        }
        if (unique.isEmpty()) {
            return null;
        }
        String joined = String.join(", ", unique.values());
        if (joined.length() > MAX_LENGTH) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Other names must be " + MAX_LENGTH + " characters or less");
        }
        return joined;
    }
}
