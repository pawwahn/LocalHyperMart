package com.hyperlocalmart.catalog.bootstrap;

import com.hyperlocalmart.catalog.entity.Category;
import com.hyperlocalmart.catalog.entity.CategoryLine;
import com.hyperlocalmart.catalog.repository.CategoryLineRepository;
import com.hyperlocalmart.catalog.repository.CategoryRepository;
import com.hyperlocalmart.catalog.service.CatalogBrowseCache;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Assigns top-level categories to seeded category lines using legacy aisle name keys
 * (matches buyer-web aisles.ts). Idempotent — only fills null category_line_id.
 */
@Component
@Order(50)
@RequiredArgsConstructor
@Slf4j
public class CategoryLineAssignmentBootstrap implements ApplicationRunner {

    private static final List<AisleRule> RULES = List.of(
            new AisleRule("Fresh items", List.of(
                    "fresh vegetables", "vegetables", "fresh fruits", "dairy, bread and eggs", "dairy",
                    "meat and seafood")),
            new AisleRule("Grocery & Kitchen", List.of(
                    "atta, rice and dal", "rice, atta and dals", "groceries", "masalas", "oils and ghee",
                    "cereals and breakfast", "masalas and dry fruits", "rice, atta and dals")),
            new AisleRule("Snacks & drinks", List.of(
                    "cold drinks and juices", "drinks", "ice creams and frozen desserts", "chips and namkeens",
                    "munchies", "snacks", "chocolates", "biscuits and cakes", "tea, coffee and milk drinks",
                    "tea, coffee and more", "sauces and spreads", "sweet corner", "sweet tooth",
                    "noodles, pasta, vermicelli", "frozen food", "instant and frozen food",
                    "dry fruits and seeds mix", "paan corner")),
            new AisleRule("Beauty & Wellness", List.of(
                    "bath and body", "bath, body and hair", "hair care", "skin care", "makeup",
                    "beauty and grooming", "hygiene & personal care", "sexual wellness", "health and nutrition",
                    "pharma and hygiene", "baby care", "beauty and grooming")),
            new AisleRule("Household & Lifestyle", List.of(
                    "home and kitchen", "puja store", "cleaners and repellents", "cleaning essentials",
                    "electronics and appliances", "stationery and games", "office and electricals",
                    "pet supplies", "fashion and accessories")));

    private final CategoryRepository categoryRepository;
    private final CategoryLineRepository categoryLineRepository;
    private final CatalogBrowseCache catalogBrowseCache;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        Map<String, CategoryLine> linesByName = categoryLineRepository.findAllByOrderBySortOrderAscNameAsc().stream()
                .collect(Collectors.toMap(l -> l.getName().toLowerCase(Locale.ROOT), l -> (l), (a, b) -> a));
        if (linesByName.isEmpty()) {
            return;
        }
        int updated = 0;
        for (Category category : categoryRepository.findAllByOrderByNameAsc()) {
            if (category.getParent() != null || category.getCategoryLine() != null) {
                continue;
            }
            String lineName = lineNameForCategory(category.getName());
            if (lineName == null) {
                continue;
            }
            CategoryLine line = linesByName.get(lineName.toLowerCase(Locale.ROOT));
            if (line == null) {
                continue;
            }
            category.setCategoryLine(line);
            categoryRepository.save(category);
            updated++;
        }
        if (updated > 0) {
            log.info("Assigned {} top-level categor{} to category lines", updated, updated == 1 ? "y" : "ies");
            catalogBrowseCache.evictAll();
        }
    }

    private static String lineNameForCategory(String categoryName) {
        String norm = categoryName == null ? "" : categoryName.toLowerCase(Locale.ROOT).trim();
        for (AisleRule rule : RULES) {
            for (String key : rule.keys) {
                if (norm.equals(key)) {
                    return rule.lineName;
                }
            }
        }
        return null;
    }

    private record AisleRule(String lineName, List<String> keys) {}
}