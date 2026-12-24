package com.hyperlocalmart.order.homeservice;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.order.client.TownClient;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Resolved town catalog: job price, issue/type options, and post-inspect rate card.
 */
@Component
@RequiredArgsConstructor
public class HomeServiceCatalog {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private final TownClient townClient;

    public CatalogSnapshot resolved(UUID townId) {
        Map<String, Object> remote = townClient.getHomeServicesCatalog(townId);
        return parseMap(remote);
    }

    public List<CategoryCard> buyerCategories(UUID townId) {
        List<CategoryCard> out = new ArrayList<>();
        for (CategoryCard category : resolved(townId).categories()) {
            List<SubJobCard> jobs = category.subJobs().stream().filter(SubJobCard::enabled).toList();
            if (!jobs.isEmpty()) {
                out.add(new CategoryCard(category.code(), category.name(), category.skillCode(), jobs));
            }
        }
        return out;
    }

    public BookingPrice priceBooking(UUID townId, String subJobCode, List<String> optionCodes) {
        CatalogSnapshot catalog = resolved(townId);
        SubJob job = catalog.require(subJobCode);
        if (!job.enabled()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "This service is not available");
        }
        Set<String> selected = new LinkedHashSet<>();
        if (optionCodes != null) {
            for (String raw : optionCodes) {
                if (raw != null && !raw.isBlank()) {
                    selected.add(raw.trim().toUpperCase());
                }
            }
        }
        Map<String, List<Option>> byGroup = new LinkedHashMap<>();
        Map<String, Option> byCode = new LinkedHashMap<>();
        for (Option option : job.options()) {
            if (!option.enabled()) {
                continue;
            }
            byCode.put(option.code(), option);
            byGroup.computeIfAbsent(option.group(), key -> new ArrayList<>()).add(option);
        }
        for (String code : selected) {
            if (!byCode.containsKey(code)) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Unknown option " + code);
            }
        }
        for (Map.Entry<String, List<Option>> entry : byGroup.entrySet()) {
            boolean multi = "TASK".equalsIgnoreCase(entry.getKey());
            long hits = entry.getValue().stream().filter(option -> selected.contains(option.code())).count();
            if (!multi && hits != 1) {
                throw new BusinessException(
                        ErrorCode.VALIDATION_ERROR,
                        "Choose " + entry.getValue().getFirst().groupLabel());
            }
            if (multi && hits > entry.getValue().size()) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid task selection");
            }
        }

        BigDecimal visit = money(job.defaultPrice());
        String priceSource = job.priceSource();
        List<Map<String, Object>> chosen = new ArrayList<>();
        for (String code : selected) {
            Option option = byCode.get(code);
            if ("REPLACE".equalsIgnoreCase(option.priceMode())) {
                visit = money(option.price());
            } else {
                visit = visit.add(money(option.price()));
            }
            if ("TOWN_OVERRIDE".equals(option.priceSource())) {
                priceSource = "TOWN_OVERRIDE";
            }
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("code", option.code());
            row.put("name", option.name());
            row.put("group", option.group());
            row.put("price", option.price());
            row.put("priceMode", option.priceMode());
            row.put("priceSource", option.priceSource());
            chosen.add(row);
        }
        visit = money(visit);
        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("subJobCode", job.code());
        snapshot.put("optionCodes", List.copyOf(selected));
        snapshot.put("options", chosen);
        snapshot.put("visitOrFixedAmount", visit);
        snapshot.put("priceSource", priceSource);
        String json;
        try {
            json = MAPPER.writeValueAsString(snapshot);
        } catch (JsonProcessingException ex) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Could not snapshot booking price");
        }
        return new BookingPrice(job, visit, priceSource, json);
    }

    public RateCardLine requireRateCardLine(UUID townId, String subJobCode, String lineCode) {
        if (lineCode == null || lineCode.isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Quote line must use a rate-card code");
        }
        SubJob job = resolved(townId).require(subJobCode);
        String want = lineCode.trim().toUpperCase();
        for (RateCardLine line : job.rateCard()) {
            if (line.enabled() && want.equals(line.code())) {
                return line;
            }
        }
        throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Quote line is not on the town rate card");
    }

    @SuppressWarnings("unchecked")
    static CatalogSnapshot parseMap(Map<String, Object> catalog) {
        List<CategoryCard> categories = new ArrayList<>();
        Map<String, SubJob> jobs = new LinkedHashMap<>();
        Object rawCats = catalog == null ? null : catalog.get("categories");
        if (!(rawCats instanceof List<?> list)) {
            return new CatalogSnapshot(List.of(), Map.of());
        }
        for (Object rawCat : list) {
            if (!(rawCat instanceof Map<?, ?> catMap)) {
                continue;
            }
            Map<String, Object> category = (Map<String, Object>) catMap;
            String categoryCode = text(category.get("code"));
            String categoryName = string(category.get("name"));
            String skillCode = text(category.get("skillCode"));
            List<SubJobCard> cards = new ArrayList<>();
            Object rawJobs = category.get("subJobs");
            if (rawJobs instanceof List<?> jobList) {
                for (Object rawJob : jobList) {
                    if (!(rawJob instanceof Map<?, ?> jobMap)) {
                        continue;
                    }
                    Map<String, Object> job = (Map<String, Object>) jobMap;
                    SubJob subJob = parseJob(job, categoryCode, categoryName, skillCode);
                    jobs.put(subJob.code(), subJob);
                    cards.add(toCard(subJob));
                }
            }
            categories.add(new CategoryCard(categoryCode, categoryName, skillCode, cards));
        }
        return new CatalogSnapshot(List.copyOf(categories), Map.copyOf(jobs));
    }

    @SuppressWarnings("unchecked")
    private static SubJob parseJob(Map<String, Object> job, String categoryCode, String categoryName, String skillCode) {
        String code = text(job.get("code"));
        HomeServicePricingKind kind = HomeServicePricingKind.valueOf(text(job.get("pricingKind")));
        List<Option> options = new ArrayList<>();
        Object rawOptions = job.get("options");
        if (rawOptions instanceof List<?> optionList) {
            for (Object raw : optionList) {
                if (raw instanceof Map<?, ?> map) {
                    Map<String, Object> option = (Map<String, Object>) map;
                    options.add(new Option(
                            text(option.get("group")),
                            string(option.get("groupLabel")),
                            text(option.get("code")),
                            string(option.get("name")),
                            money(option.get("price")),
                            text(option.get("priceMode")).isBlank() ? "ADDON" : text(option.get("priceMode")),
                            bool(option.get("enabled"), true),
                            source(option.get("priceSource"))));
                }
            }
        }
        List<RateCardLine> rateCard = new ArrayList<>();
        Object rawRate = job.get("rateCard");
        if (rawRate instanceof List<?> rateList) {
            for (Object raw : rateList) {
                if (raw instanceof Map<?, ?> map) {
                    Map<String, Object> line = (Map<String, Object>) map;
                    rateCard.add(new RateCardLine(
                            text(line.get("code")),
                            string(line.get("name")),
                            text(line.get("kind")).isBlank() ? "LABOUR" : text(line.get("kind")),
                            money(line.get("price")),
                            bool(line.get("enabled"), true),
                            source(line.get("priceSource"))));
                }
            }
        }
        BigDecimal defaultPrice = money(job.get("defaultPrice"));
        BigDecimal startsAt = job.get("startsAt") != null ? money(job.get("startsAt")) : startsAt(defaultPrice, options);
        return new SubJob(
                code,
                string(job.get("name")),
                kind,
                defaultPrice,
                startsAt,
                intVal(job.get("durationMinutes"), 60),
                bool(job.get("enabled"), true),
                categoryCode,
                categoryName,
                skillCode,
                source(job.get("priceSource")),
                List.copyOf(options),
                List.copyOf(rateCard));
    }

    private static SubJobCard toCard(SubJob job) {
        return new SubJobCard(
                job.code(),
                job.name(),
                job.pricingKind().name(),
                job.defaultPrice(),
                job.startsAt(),
                job.durationMinutes(),
                job.enabled(),
                job.priceSource(),
                job.options().stream().filter(Option::enabled).map(HomeServiceCatalog::toOptionCard).toList(),
                job.rateCard().stream().filter(RateCardLine::enabled).map(HomeServiceCatalog::toRateCard).toList());
    }

    private static OptionCard toOptionCard(Option option) {
        return new OptionCard(
                option.group(),
                option.groupLabel(),
                option.code(),
                option.name(),
                option.price(),
                option.priceMode(),
                option.enabled(),
                option.priceSource());
    }

    private static RateCardCard toRateCard(RateCardLine line) {
        return new RateCardCard(line.code(), line.name(), line.kind(), line.price(), line.enabled(), line.priceSource());
    }

    private static BigDecimal startsAt(BigDecimal defaultPrice, List<Option> options) {
        BigDecimal start = money(defaultPrice);
        for (Option option : options) {
            if (option.enabled() && "REPLACE".equalsIgnoreCase(option.priceMode())
                    && option.price().compareTo(start) < 0) {
                start = option.price();
            }
        }
        return start;
    }

    private static String text(Object value) {
        return value == null ? "" : String.valueOf(value).trim().toUpperCase();
    }

    private static String string(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }

    private static boolean bool(Object value, boolean fallback) {
        if (value instanceof Boolean b) {
            return b;
        }
        if (value == null) {
            return fallback;
        }
        return Boolean.parseBoolean(String.valueOf(value));
    }

    private static int intVal(Object value, int fallback) {
        if (value instanceof Number number) {
            return number.intValue();
        }
        try {
            return Integer.parseInt(String.valueOf(value));
        } catch (Exception ex) {
            return fallback;
        }
    }

    private static String source(Object value) {
        String text = text(value);
        return text.isBlank() ? "APP_DEFAULT" : text;
    }

    private static BigDecimal money(Object value) {
        if (value == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        if (value instanceof BigDecimal decimal) {
            return decimal.setScale(2, RoundingMode.HALF_UP);
        }
        if (value instanceof Number number) {
            return BigDecimal.valueOf(number.doubleValue()).setScale(2, RoundingMode.HALF_UP);
        }
        try {
            return new BigDecimal(String.valueOf(value)).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException ex) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
    }

    public record CatalogSnapshot(List<CategoryCard> categories, Map<String, SubJob> jobsByCode) {
        public SubJob require(String subJobCode) {
            if (subJobCode == null || subJobCode.isBlank()) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Unknown home service job");
            }
            SubJob job = jobsByCode.get(subJobCode.trim().toUpperCase());
            if (job == null) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Unknown home service job");
            }
            return job;
        }

        public Optional<SubJob> find(String subJobCode) {
            if (subJobCode == null || subJobCode.isBlank()) {
                return Optional.empty();
            }
            return Optional.ofNullable(jobsByCode.get(subJobCode.trim().toUpperCase()));
        }
    }

    public record SubJob(
            String code,
            String name,
            HomeServicePricingKind pricingKind,
            BigDecimal defaultPrice,
            BigDecimal startsAt,
            int durationMinutes,
            boolean enabled,
            String categoryCode,
            String categoryName,
            String skillCode,
            String priceSource,
            List<Option> options,
            List<RateCardLine> rateCard) {
    }

    public record Option(
            String group,
            String groupLabel,
            String code,
            String name,
            BigDecimal price,
            String priceMode,
            boolean enabled,
            String priceSource) {
    }

    public record RateCardLine(
            String code,
            String name,
            String kind,
            BigDecimal price,
            boolean enabled,
            String priceSource) {
    }

    public record CategoryCard(String code, String name, String skillCode, List<SubJobCard> subJobs) {
    }

    public record SubJobCard(
            String code,
            String name,
            String pricingKind,
            BigDecimal defaultPrice,
            BigDecimal startsAt,
            int durationMinutes,
            boolean enabled,
            String priceSource,
            List<OptionCard> options,
            List<RateCardCard> rateCard) {
    }

    public record OptionCard(
            String group,
            String groupLabel,
            String code,
            String name,
            BigDecimal price,
            String priceMode,
            boolean enabled,
            String priceSource) {
    }

    public record RateCardCard(
            String code,
            String name,
            String kind,
            BigDecimal price,
            boolean enabled,
            String priceSource) {
    }

    public record BookingPrice(SubJob job, BigDecimal visitOrFixed, String priceSource, String questionnaireJson) {
    }
}
