package com.hyperlocalmart.town.home;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;

import java.io.InputStream;
import java.util.LinkedHashMap;
import java.util.Map;

/** Classpath catalog seed aligned with web/shared/home-services/catalog.ts */
@Slf4j
public final class HomeServicesCatalogDefaults {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final Map<String, Object> CATALOG;

    static {
        try (InputStream in = HomeServicesCatalogDefaults.class.getResourceAsStream("/home-services/catalog-seed.json")) {
            if (in == null) {
                throw new IllegalStateException("Missing home-services/catalog-seed.json");
            }
            CATALOG = MAPPER.readValue(in, new TypeReference<LinkedHashMap<String, Object>>() {});
        } catch (Exception e) {
            log.error("Failed to load home services catalog seed", e);
            throw new ExceptionInInitializerError(e);
        }
    }

    private HomeServicesCatalogDefaults() {}

    public static Map<String, Object> catalogJson() {
        return new LinkedHashMap<>(CATALOG);
    }
}