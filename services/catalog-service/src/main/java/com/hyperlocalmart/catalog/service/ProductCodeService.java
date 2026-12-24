package com.hyperlocalmart.catalog.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class ProductCodeService {

    private final JdbcTemplate jdbcTemplate;

    public String nextCode() {
        Long next = jdbcTemplate.queryForObject("SELECT nextval('master_item_product_code_seq')", Long.class);
        if (next == null) {
            throw new IllegalStateException("Could not allocate product code");
        }
        return "P-" + String.format("%09d", next);
    }
}
