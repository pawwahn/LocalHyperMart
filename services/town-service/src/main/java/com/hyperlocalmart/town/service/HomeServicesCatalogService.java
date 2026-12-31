package com.hyperlocalmart.town.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.town.entity.PlatformHomeServicesSettings;
import com.hyperlocalmart.town.entity.TownConfig;
import com.hyperlocalmart.town.home.HomeServicesCatalogDefaults;
import com.hyperlocalmart.town.repository.TownConfigRepository;
import com.hyperlocalmart.town.repository.TownRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HomeServicesCatalogService {

    private static final String OPERATIONAL_KEY = "operational";
    private static final String OVERRIDE_KEY = "homeServicesPriceOverrides";
    private static final String ENABLED_KEY = "homeServicesEnabledOverrides";

    private final PlatformHomeServicesSettingsService settingsService;
    private final TownConfigRepository townConfigRepository;
    private final TownRepository townRepository;
    private final TownConfigService townConfigService;
    private final HomeServicesAuditRecorder auditRecorder;

    @Transactional(readOnly = true)
    public Map<String, Object> appCatalog() {
        return catalogView(null, false);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> townCatalog(UUID townId) {
        requireTown(townId);
        return catalogView(townId, false);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> resolvedBuyerCatalog(UUID townId) {
        requireTown(townId);
        return catalogView(townId, true);
    }

    @Transactional
    public Map<String, Object> saveAppCatalog(List<PriceItem> items, UUID actorId) {
        Map<String, Object> before = catalogView(null, false);
        Map<String, Object> catalog = mergedAppCatalog();
        applyItems(catalog, items, false);
        catalog = persistableCatalog(catalog);
        settingsService.update(
                new PlatformHomeServicesSettingsService.UpdateCommand(
                        null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, catalog),
                actorId);
        Map<String, Object> after = catalogView(null, false);
        auditRecorder.recordCatalog(actorId, null, before, after);
        return after;
    }

    @Transactional
    public Map<String, Object> saveTownOverrides(UUID townId, List<PriceItem> items, UUID actorId) {
        requireTown(townId);
        Map<String, Object> before = catalogView(townId, false);
        townConfigService.ensureDefaultOperationalConfig(townId);
        TownConfig config = townConfigRepository
                .findFirstByTownIdAndConfigKeyAndEffectiveToIsNullOrderByEffectiveFromDesc(townId, OPERATIONAL_KEY)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Town config not found"));
        Map<String, Object> value = config.getConfigValue() != null
                ? new LinkedHashMap<>(config.getConfigValue())
                : new LinkedHashMap<>();
        Map<String, Object> overrides = overrideMap(value.get(OVERRIDE_KEY));
        Map<String, Object> enabledOverrides = overrideMap(value.get(ENABLED_KEY));
        if (items != null) {
            for (PriceItem item : items) {
                if (item == null || item.code() == null || item.code().isBlank()) {
                    continue;
                }
                String code = item.code().trim().toUpperCase();
                if (item.enabled() != null) {
                    enabledOverrides.put(code, item.enabled());
                }
                if (item.inherit()) {
                    overrides.remove(code);
                    continue;
                }
                if (item.price() == null || item.price().compareTo(BigDecimal.ZERO) < 0) {
                    throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Price must be 0 or more for " + code);
                }
                overrides.put(code, item.price().setScale(2, RoundingMode.HALF_UP));
            }
        }
        value.put(OVERRIDE_KEY, overrides);
        value.put(ENABLED_KEY, enabledOverrides);
        config.setConfigValue(value);
        config.setUpdatedAt(Instant.now());
        townConfigRepository.save(config);
        Map<String, Object> after = catalogView(townId, false);
        auditRecorder.recordCatalog(actorId, townId, before, after);
        return after;
    }

    @Transactional
    public Map<String, Object> addCategory(String name, String skillCode, UUID actorId) {
        String cleanName = requireName(name);
        Map<String, Object> before = catalogView(null, false);
        Map<String, Object> catalog = mergedAppCatalog();
        String code = uniqueCode(catalog, cleanName);
        String skill = skillCode == null || skillCode.isBlank() ? "INSTA_ASSIST" : skillCode.trim().toUpperCase(Locale.ROOT);
        Map<String, Object> category = new LinkedHashMap<>();
        category.put("code", code);
        category.put("name", cleanName);
        category.put("skillCode", skill);
        category.put("enabled", true);
        category.put("subJobs", new ArrayList<Map<String, Object>>());
        mutableRows(catalog, "categories").add(category);
        return saveMerged(catalog, actorId, before);
    }

    @Transactional
    public Map<String, Object> addJob(
            String categoryCode,
            String name,
            BigDecimal price,
            Integer durationMinutes,
            UUID actorId) {
        String cleanName = requireName(name);
        if (price == null || price.compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Price must be 0 or more");
        }
        int minutes = durationMinutes == null ? 60 : durationMinutes;
        if (minutes < 15 || minutes > 12 * 60) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Duration must be between 15 minutes and 12 hours");
        }
        Map<String, Object> before = catalogView(null, false);
        Map<String, Object> catalog = mergedAppCatalog();
        Map<String, Object> category = findCategory(catalog, categoryCode);
        String code = uniqueCode(catalog, cleanName);
        Map<String, Object> job = new LinkedHashMap<>();
        job.put("code", code);
        job.put("name", cleanName);
        job.put("pricingKind", "FIXED");
        job.put("defaultPrice", price.setScale(2, RoundingMode.HALF_UP));
        job.put("durationMinutes", minutes);
        job.put("enabled", true);
        job.put("options", copyTaskTemplate(category, code));
        job.put("rateCard", new ArrayList<Map<String, Object>>());
        mutableRows(category, "subJobs").add(job);
        return saveMerged(catalog, actorId, before);
    }

    @Transactional
    public Map<String, Object> addOption(String jobCode, String name, BigDecimal price, UUID actorId) {
        String cleanName = requireName(name);
        if (price == null || price.compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Price must be 0 or more");
        }
        Map<String, Object> before = catalogView(null, false);
        Map<String, Object> catalog = mergedAppCatalog();
        Map<String, Object> job = findJob(catalog, jobCode);
        String code = uniqueCode(catalog, text(job.get("code")) + "_" + cleanName);
        Map<String, Object> option = new LinkedHashMap<>();
        option.put("group", "TASK");
        option.put("groupLabel", "Tasks");
        option.put("code", code);
        option.put("name", cleanName);
        option.put("price", price.setScale(2, RoundingMode.HALF_UP));
        option.put("priceMode", "ADDON");
        option.put("enabled", true);
        mutableRows(job, "options").add(option);
        return saveMerged(catalog, actorId, before);
    }

    @Transactional
    public Map<String, Object> addRateLine(String jobCode, String name, BigDecimal price, String kind, UUID actorId) {
        String cleanName = requireName(name);
        if (price == null || price.compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Price must be 0 or more");
        }
        String cleanKind = kind == null || kind.isBlank() ? "LABOUR" : kind.trim().toUpperCase(Locale.ROOT);
        if (!"LABOUR".equals(cleanKind) && !"PARTS".equals(cleanKind)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Rate line must be labour or parts");
        }
        Map<String, Object> before = catalogView(null, false);
        Map<String, Object> catalog = mergedAppCatalog();
        Map<String, Object> job = findJob(catalog, jobCode);
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("code", uniqueCode(catalog, text(job.get("code")) + "_" + cleanName));
        line.put("name", cleanName);
        line.put("kind", cleanKind);
        line.put("price", price.setScale(2, RoundingMode.HALF_UP));
        line.put("enabled", true);
        mutableRows(job, "rateCard").add(line);
        return saveMerged(catalog, actorId, before);
    }

    @Transactional
    public Map<String, Object> deleteRow(String code, UUID actorId) {
        String want = text(code);
        if (want.isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Row is required");
        }
        Map<String, Object> before = catalogView(null, false);
        Map<String, Object> catalog = mergedAppCatalog();
        Set<String> removed = removedCodes(catalog);
        if (!removeRow(catalog, want, removed)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Catalog row not found");
        }
        catalog.put("removedCodes", new ArrayList<>(removed));
        return saveMerged(catalog, actorId, before);
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> mutableRows(Map<String, Object> parent, String key) {
        Object raw = parent.get(key);
        if (raw instanceof List<?> list) {
            return (List<Map<String, Object>>) list;
        }
        List<Map<String, Object>> created = new ArrayList<>();
        parent.put(key, created);
        return created;
    }

    private Map<String, Object> saveMerged(Map<String, Object> catalog, UUID actorId, Map<String, Object> before) {
        Map<String, Object> persisted = persistableCatalog(catalog);
        settingsService.update(
                new PlatformHomeServicesSettingsService.UpdateCommand(
                        null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, persisted),
                actorId);
        Map<String, Object> after = catalogView(null, false);
        auditRecorder.recordCatalog(actorId, null, before, after);
        return after;
    }

    private List<Map<String, Object>> copyTaskTemplate(Map<String, Object> category, String jobCode) {
        List<Map<String, Object>> template = List.of();
        for (Map<String, Object> job : jobs(category)) {
            List<Map<String, Object>> tasks = options(job).stream()
                    .filter(option -> "TASK".equals(text(option.get("group"))))
                    .toList();
            if (!tasks.isEmpty()) {
                template = tasks;
                break;
            }
        }
        List<Map<String, Object>> out = new ArrayList<>();
        Set<String> used = new LinkedHashSet<>();
        for (Map<String, Object> task : template) {
            String suffix = text(task.get("name")).replaceAll("[^A-Z0-9]+", "_");
            String code = jobCode + "_" + (suffix.isBlank() ? "TASK" : suffix);
            int n = 2;
            String unique = code;
            while (!used.add(unique)) {
                unique = code + "_" + n++;
            }
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("group", "TASK");
            row.put("groupLabel", "Tasks");
            row.put("code", unique);
            row.put("name", String.valueOf(task.get("name")));
            row.put("price", money(task.get("price")));
            row.put("priceMode", "ADDON");
            row.put("enabled", true);
            out.add(row);
        }
        return out;
    }

    private Map<String, Object> findCategory(Map<String, Object> catalog, String categoryCode) {
        String want = text(categoryCode);
        for (Map<String, Object> category : categories(catalog)) {
            if (want.equals(text(category.get("code")))) {
                return category;
            }
        }
        throw new BusinessException(ErrorCode.NOT_FOUND, "Category not found");
    }

    private Map<String, Object> findJob(Map<String, Object> catalog, String jobCode) {
        String want = text(jobCode);
        for (Map<String, Object> category : categories(catalog)) {
            for (Map<String, Object> job : jobs(category)) {
                if (want.equals(text(job.get("code")))) {
                    return job;
                }
            }
        }
        throw new BusinessException(ErrorCode.NOT_FOUND, "Service not found");
    }

    private String uniqueCode(Map<String, Object> catalog, String name) {
        String base = name.trim().toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]+", "_").replaceAll("^_|_$", "");
        if (base.isBlank()) {
            base = "SERVICE";
        }
        if (base.length() > 40) {
            base = base.substring(0, 40);
        }
        Set<String> used = allCodes(catalog);
        used.addAll(removedCodes(catalog));
        if (used.add(base)) {
            return base;
        }
        for (int i = 2; i < 1000; i++) {
            String next = base + "_" + i;
            if (used.add(next)) {
                return next;
            }
        }
        throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Could not create a unique code");
    }

    private Set<String> allCodes(Map<String, Object> catalog) {
        Set<String> used = new LinkedHashSet<>();
        for (Map<String, Object> category : categories(catalog)) {
            used.add(text(category.get("code")));
            for (Map<String, Object> job : jobs(category)) {
                used.add(text(job.get("code")));
                for (Map<String, Object> option : options(job)) {
                    used.add(text(option.get("code")));
                }
                for (Map<String, Object> line : rateCard(job)) {
                    used.add(text(line.get("code")));
                }
            }
        }
        return used;
    }

    private String requireName(String name) {
        if (name == null || name.trim().isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Name is required");
        }
        String clean = name.trim();
        if (clean.length() > 80) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Name is too long");
        }
        return clean;
    }

    public BigDecimal quotePrice(UUID townId, String code) {
        if (code == null || code.isBlank()) {
            return null;
        }
        Map<String, Object> catalog = resolvedBuyerCatalog(townId);
        String want = code.trim().toUpperCase();
        for (Map<String, Object> category : categories(catalog)) {
            for (Map<String, Object> job : jobs(category)) {
                for (Map<String, Object> line : rateCard(job)) {
                    if (want.equals(text(line.get("code")))) {
                        return money(line.get("price"));
                    }
                }
            }
        }
        return null;
    }

    private Map<String, Object> persistableCatalog(Map<String, Object> catalog) {
        List<Map<String, Object>> outCats = new ArrayList<>();
        for (Map<String, Object> category : categories(catalog)) {
            Map<String, Object> cat = new LinkedHashMap<>();
            cat.put("code", category.get("code"));
            cat.put("name", category.get("name"));
            cat.put("skillCode", category.get("skillCode"));
            cat.put("enabled", bool(category.get("enabled"), true));
            List<Map<String, Object>> outJobs = new ArrayList<>();
            for (Map<String, Object> job : jobs(category)) {
                Map<String, Object> next = new LinkedHashMap<>();
                next.put("code", job.get("code"));
                next.put("name", job.get("name"));
                next.put("pricingKind", job.get("pricingKind"));
                next.put("defaultPrice", money(job.get("defaultPrice")));
                next.put("durationMinutes", job.get("durationMinutes"));
                next.put("enabled", bool(job.get("enabled"), true));
                List<Map<String, Object>> opts = new ArrayList<>();
                for (Map<String, Object> option : options(job)) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("group", option.get("group"));
                    row.put("groupLabel", option.get("groupLabel"));
                    row.put("code", option.get("code"));
                    row.put("name", option.get("name"));
                    row.put("price", money(option.get("price")));
                    row.put("priceMode", option.get("priceMode"));
                    row.put("enabled", bool(option.get("enabled"), true));
                    opts.add(row);
                }
                next.put("options", opts);
                List<Map<String, Object>> rates = new ArrayList<>();
                for (Map<String, Object> line : rateCard(job)) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("code", line.get("code"));
                    row.put("name", line.get("name"));
                    row.put("kind", line.get("kind"));
                    row.put("price", money(line.get("price")));
                    row.put("enabled", bool(line.get("enabled"), true));
                    rates.add(row);
                }
                next.put("rateCard", rates);
                outJobs.add(next);
            }
            cat.put("subJobs", outJobs);
            outCats.add(cat);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("categories", outCats);
        out.put("removedCodes", new ArrayList<>(removedCodes(catalog)));
        return out;
    }

    private Map<String, Object> catalogView(UUID townId, boolean buyerOnly) {
        Map<String, Object> app = mergedAppCatalog();
        Map<String, Object> overrides = townId == null ? Map.of() : townOverrides(townId);
        Map<String, Object> enabledOverrides = townId == null ? Map.of() : townEnabledOverrides(townId);
        List<Map<String, Object>> outCategories = new ArrayList<>();
        for (Map<String, Object> category : categories(app)) {
            Map<String, Object> cat = new LinkedHashMap<>(category);
            applyEnabled(cat, text(category.get("code")), enabledOverrides);
            List<Map<String, Object>> outJobs = new ArrayList<>();
            for (Map<String, Object> job : jobs(category)) {
                Map<String, Object> workingJob = new LinkedHashMap<>(job);
                applyEnabled(workingJob, text(job.get("code")), enabledOverrides);
                if (buyerOnly && (!bool(cat.get("enabled"), true) || !bool(workingJob.get("enabled"), true))) {
                    continue;
                }
                Map<String, Object> nextJob = pricedJob(workingJob, overrides, townId != null);
                applyEnabledRows(nextJob, "options", enabledOverrides);
                applyEnabledRows(nextJob, "rateCard", enabledOverrides);
                if (buyerOnly) {
                    nextJob.put("options", enabledOnly(options(nextJob)));
                    nextJob.put("rateCard", enabledOnly(rateCard(nextJob)));
                }
                outJobs.add(nextJob);
            }
            if (buyerOnly && outJobs.isEmpty()) {
                continue;
            }
            cat.put("subJobs", outJobs);
            outCategories.add(cat);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("townId", townId);
        out.put("categories", outCategories);
        return out;
    }

    private Map<String, Object> pricedJob(Map<String, Object> job, Map<String, Object> overrides, boolean townScope) {
        Map<String, Object> next = new LinkedHashMap<>(job);
        applyPrice(next, "defaultPrice", text(job.get("code")), overrides, townScope);
        List<Map<String, Object>> nextOptions = new ArrayList<>();
        for (Map<String, Object> option : options(job)) {
            Map<String, Object> row = new LinkedHashMap<>(option);
            applyPrice(row, "price", text(option.get("code")), overrides, townScope);
            nextOptions.add(row);
        }
        next.put("options", nextOptions);
        List<Map<String, Object>> nextRate = new ArrayList<>();
        for (Map<String, Object> line : rateCard(job)) {
            Map<String, Object> row = new LinkedHashMap<>(line);
            applyPrice(row, "price", text(line.get("code")), overrides, townScope);
            nextRate.add(row);
        }
        next.put("rateCard", nextRate);
        next.put("startsAt", startsAt(next));
        return next;
    }

    private void applyPrice(
            Map<String, Object> row,
            String field,
            String code,
            Map<String, Object> overrides,
            boolean townScope) {
        BigDecimal appPrice = money(row.get(field));
        row.put("appPrice", appPrice);
        if (!townScope) {
            row.put(field, appPrice);
            row.put("priceSource", "APP_DEFAULT");
            return;
        }
        Object override = overrides.get(code);
        if (override != null) {
            BigDecimal townPrice = money(override);
            row.put("townPrice", townPrice);
            row.put(field, townPrice);
            row.put("priceSource", "TOWN_OVERRIDE");
        } else {
            row.put("townPrice", null);
            row.put(field, appPrice);
            row.put("priceSource", "APP_DEFAULT");
        }
    }

    private BigDecimal startsAt(Map<String, Object> job) {
        BigDecimal start = money(job.get("defaultPrice"));
        for (Map<String, Object> option : options(job)) {
            if (!"REPLACE".equalsIgnoreCase(text(option.get("priceMode")))) {
                continue;
            }
            BigDecimal price = money(option.get("price"));
            if (price.compareTo(start) < 0) {
                start = price;
            }
        }
        return start;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> mergedAppCatalog() {
        Map<String, Object> seed = HomeServicesCatalogDefaults.catalogJson();
        PlatformHomeServicesSettings settings = settingsService.get();
        Map<String, Object> stored = settings.getCatalogJson() == null
                ? Map.of()
                : settings.getCatalogJson();
        Set<String> removed = removedCodes(stored);
        Map<String, Map<String, Object>> storedJobs = indexJobs(stored);
        Map<String, Map<String, Object>> storedOptions = indexNested(stored, "options");
        Map<String, Map<String, Object>> storedRate = indexNested(stored, "rateCard");
        Map<String, Map<String, Object>> storedCats = indexCategories(stored);

        List<Map<String, Object>> outCats = new ArrayList<>();
        for (Map<String, Object> seedCat : categories(seed)) {
            if (removed.contains(text(seedCat.get("code")))) {
                continue;
            }
            Map<String, Object> cat = new LinkedHashMap<>(seedCat);
            Map<String, Object> storedCat = storedCats.get(text(seedCat.get("code")));
            boolean legacyCatalog = storedJobs.values().stream().noneMatch(job -> job.get("options") instanceof List<?>);
            if (storedCat != null) {
                overlay(cat, storedCat, "name");
                if (!legacyCatalog) {
                    overlay(cat, storedCat, "enabled");
                }
            }
            List<Map<String, Object>> outJobs = new ArrayList<>();
            for (Map<String, Object> seedJob : jobs(seedCat)) {
                if (removed.contains(text(seedJob.get("code")))) {
                    continue;
                }
                Map<String, Object> job = new LinkedHashMap<>(seedJob);
                Map<String, Object> storedJob = storedJobs.get(text(seedJob.get("code")));
                if (storedJob != null) {
                    overlay(job, storedJob, "name", "defaultPrice", "durationMinutes", "pricingKind");
                    if (!legacyCatalog) {
                        overlay(job, storedJob, "enabled");
                    }
                }
                job.put("options", dropRemoved(appendJobRows(
                        mergeRows(options(seedJob), storedOptions, "price"),
                        storedJob == null ? List.of() : options(storedJob)), removed));
                job.put("rateCard", dropRemoved(appendJobRows(
                        mergeRows(rateCard(seedJob), storedRate, "price"),
                        storedJob == null ? List.of() : rateCard(storedJob)), removed));
                outJobs.add(job);
            }
            appendStoredJobs(outJobs, stored, text(seedCat.get("code")), removed);
            if ("INSTA_ASSIST".equals(text(seedCat.get("code")))) {
                appendStoredJobs(outJobs, stored, "OTHER_HELP", removed);
            }
            cat.put("subJobs", outJobs);
            outCats.add(cat);
        }
        appendStoredCategories(outCats, stored, removed);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("categories", outCats);
        out.put("removedCodes", new ArrayList<>(removed));
        return out;
    }

    private void appendStoredJobs(
            List<Map<String, Object>> outJobs,
            Map<String, Object> stored,
            String categoryCode,
            Set<String> removed) {
        Set<String> present = new LinkedHashSet<>();
        for (Map<String, Object> job : outJobs) {
            present.add(text(job.get("code")));
        }
        for (Map<String, Object> storedCat : categories(stored)) {
            if (!categoryCode.equals(text(storedCat.get("code")))) {
                continue;
            }
            for (Map<String, Object> storedJob : jobs(storedCat)) {
                String code = text(storedJob.get("code"));
                if (code.isBlank() || present.contains(code) || removed.contains(code) || text(storedJob.get("name")).isBlank()) {
                    continue;
                }
                Map<String, Object> copied = copyJob(storedJob);
                copied.put("options", dropRemoved(options(copied), removed));
                copied.put("rateCard", dropRemoved(rateCard(copied), removed));
                outJobs.add(copied);
                present.add(code);
            }
        }
    }

    private void appendStoredCategories(List<Map<String, Object>> outCats, Map<String, Object> stored, Set<String> removed) {
        Set<String> present = new LinkedHashSet<>();
        for (Map<String, Object> category : outCats) {
            present.add(text(category.get("code")));
        }
        for (Map<String, Object> storedCat : categories(stored)) {
            String code = text(storedCat.get("code"));
            if (code.isBlank() || "OTHER_HELP".equals(code) || present.contains(code) || removed.contains(code)
                    || text(storedCat.get("name")).isBlank()) {
                continue;
            }
            Map<String, Object> cat = new LinkedHashMap<>();
            cat.put("code", code);
            cat.put("name", String.valueOf(storedCat.get("name")).trim());
            String skill = text(storedCat.get("skillCode"));
            cat.put("skillCode", skill.isBlank() ? "INSTA_ASSIST" : skill);
            cat.put("enabled", bool(storedCat.get("enabled"), true));
            List<Map<String, Object>> nextJobs = new ArrayList<>();
            for (Map<String, Object> job : jobs(storedCat)) {
                String jobCode = text(job.get("code"));
                if (jobCode.isBlank() || removed.contains(jobCode) || text(job.get("name")).isBlank()) {
                    continue;
                }
                Map<String, Object> copied = copyJob(job);
                copied.put("options", dropRemoved(options(copied), removed));
                copied.put("rateCard", dropRemoved(rateCard(copied), removed));
                nextJobs.add(copied);
            }
            cat.put("subJobs", nextJobs);
            outCats.add(cat);
            present.add(code);
        }
    }

    private List<Map<String, Object>> dropRemoved(List<Map<String, Object>> rows, Set<String> removed) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            if (!removed.contains(text(row.get("code")))) {
                out.add(row);
            }
        }
        return out;
    }

    private Set<String> removedCodes(Map<String, Object> catalog) {
        Set<String> out = new LinkedHashSet<>();
        Object raw = catalog == null ? null : catalog.get("removedCodes");
        if (raw instanceof List<?> list) {
            for (Object item : list) {
                String code = text(item);
                if (!code.isBlank()) {
                    out.add(code);
                }
            }
        }
        return out;
    }

    private boolean removeRow(Map<String, Object> catalog, String want, Set<String> removed) {
        List<Map<String, Object>> cats = mutableRows(catalog, "categories");
        for (int i = 0; i < cats.size(); i++) {
            Map<String, Object> category = cats.get(i);
            if (want.equals(text(category.get("code")))) {
                markCategory(category, removed);
                cats.remove(i);
                return true;
            }
            List<Map<String, Object>> jobRows = mutableRows(category, "subJobs");
            for (int j = 0; j < jobRows.size(); j++) {
                Map<String, Object> job = jobRows.get(j);
                if (want.equals(text(job.get("code")))) {
                    markJob(job, removed);
                    jobRows.remove(j);
                    return true;
                }
                if (removeNested(job, "options", want, removed) || removeNested(job, "rateCard", want, removed)) {
                    return true;
                }
            }
        }
        return false;
    }

    private boolean removeNested(Map<String, Object> job, String field, String want, Set<String> removed) {
        List<Map<String, Object>> rows = mutableRows(job, field);
        for (int i = 0; i < rows.size(); i++) {
            if (want.equals(text(rows.get(i).get("code")))) {
                removed.add(want);
                rows.remove(i);
                return true;
            }
        }
        return false;
    }

    private void markCategory(Map<String, Object> category, Set<String> removed) {
        removed.add(text(category.get("code")));
        for (Map<String, Object> job : jobs(category)) {
            markJob(job, removed);
        }
    }

    private void markJob(Map<String, Object> job, Set<String> removed) {
        removed.add(text(job.get("code")));
        for (Map<String, Object> option : options(job)) {
            removed.add(text(option.get("code")));
        }
        for (Map<String, Object> line : rateCard(job)) {
            removed.add(text(line.get("code")));
        }
    }

    private List<Map<String, Object>> appendJobRows(
            List<Map<String, Object>> rows,
            List<Map<String, Object>> storedRows) {
        Set<String> present = new LinkedHashSet<>();
        for (Map<String, Object> row : rows) {
            present.add(text(row.get("code")));
        }
        List<Map<String, Object>> out = new ArrayList<>(rows);
        for (Map<String, Object> stored : storedRows) {
            String code = text(stored.get("code"));
            if (code.isBlank() || present.contains(code)) {
                continue;
            }
            out.add(new LinkedHashMap<>(stored));
            present.add(code);
        }
        return out;
    }

    private Map<String, Object> copyJob(Map<String, Object> source) {
        Map<String, Object> job = new LinkedHashMap<>();
        job.put("code", text(source.get("code")));
        job.put("name", String.valueOf(source.get("name")).trim());
        String kind = text(source.get("pricingKind"));
        job.put("pricingKind", kind.isBlank() ? "FIXED" : kind);
        job.put("defaultPrice", money(source.get("defaultPrice")));
        job.put("durationMinutes", intMinutes(source.get("durationMinutes")));
        job.put("enabled", bool(source.get("enabled"), true));
        List<Map<String, Object>> opts = new ArrayList<>();
        for (Map<String, Object> option : options(source)) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("group", text(option.get("group")).isBlank() ? "TASK" : text(option.get("group")));
            row.put("groupLabel", option.get("groupLabel") == null ? "Tasks" : String.valueOf(option.get("groupLabel")));
            row.put("code", text(option.get("code")));
            row.put("name", String.valueOf(option.get("name")));
            row.put("price", money(option.get("price")));
            row.put("priceMode", text(option.get("priceMode")).isBlank() ? "ADDON" : text(option.get("priceMode")));
            row.put("enabled", bool(option.get("enabled"), true));
            opts.add(row);
        }
        job.put("options", opts);
        List<Map<String, Object>> rates = new ArrayList<>();
        for (Map<String, Object> line : rateCard(source)) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("code", text(line.get("code")));
            row.put("name", String.valueOf(line.get("name")));
            row.put("kind", text(line.get("kind")).isBlank() ? "LABOUR" : text(line.get("kind")));
            row.put("price", money(line.get("price")));
            row.put("enabled", bool(line.get("enabled"), true));
            rates.add(row);
        }
        job.put("rateCard", rates);
        return job;
    }

    private int intMinutes(Object value) {
        if (value instanceof Number number) {
            return Math.max(15, number.intValue());
        }
        try {
            return Math.max(15, Integer.parseInt(String.valueOf(value)));
        } catch (Exception ex) {
            return 60;
        }
    }

    private List<Map<String, Object>> mergeRows(
            List<Map<String, Object>> seedRows,
            Map<String, Map<String, Object>> stored,
            String priceField) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> seed : seedRows) {
            Map<String, Object> row = new LinkedHashMap<>(seed);
            Map<String, Object> hit = stored.get(text(seed.get("code")));
            if (hit != null) {
                overlay(row, hit, "name", "enabled", priceField, "priceMode", "kind", "group", "groupLabel");
            }
            out.add(row);
        }
        return out;
    }

    private void applyItems(Map<String, Object> catalog, List<PriceItem> items, boolean town) {
        if (items == null) {
            return;
        }
        Map<String, PriceItem> byCode = new LinkedHashMap<>();
        for (PriceItem item : items) {
            if (item != null && item.code() != null && !item.code().isBlank()) {
                byCode.put(item.code().trim().toUpperCase(), item);
            }
        }
        for (Map<String, Object> category : categories(catalog)) {
            applyItem(category, byCode.get(text(category.get("code"))), "defaultPrice", town);
            for (Map<String, Object> job : jobs(category)) {
                applyItem(job, byCode.get(text(job.get("code"))), "defaultPrice", town);
                for (Map<String, Object> option : options(job)) {
                    applyItem(option, byCode.get(text(option.get("code"))), "price", town);
                }
                for (Map<String, Object> line : rateCard(job)) {
                    applyItem(line, byCode.get(text(line.get("code"))), "price", town);
                }
            }
        }
    }

    private void applyItem(Map<String, Object> row, PriceItem item, String priceField, boolean town) {
        if (item == null) {
            return;
        }
        if (item.enabled() != null) {
            row.put("enabled", item.enabled());
        }
        if (item.price() != null) {
            if (item.price().compareTo(BigDecimal.ZERO) < 0) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Price must be 0 or more");
            }
            row.put(priceField, item.price().setScale(2, RoundingMode.HALF_UP));
        }
    }

    private Map<String, Object> townOverrides(UUID townId) {
        return townConfigMap(townId, OVERRIDE_KEY);
    }

    private Map<String, Object> townEnabledOverrides(UUID townId) {
        return townConfigMap(townId, ENABLED_KEY);
    }

    private Map<String, Object> townConfigMap(UUID townId, String key) {
        return townConfigRepository
                .findFirstByTownIdAndConfigKeyAndEffectiveToIsNullOrderByEffectiveFromDesc(townId, OPERATIONAL_KEY)
                .map(TownConfig::getConfigValue)
                .map(value -> overrideMap(value.get(key)))
                .orElseGet(LinkedHashMap::new);
    }

    private void applyEnabled(Map<String, Object> row, String code, Map<String, Object> enabledOverrides) {
        if (enabledOverrides.containsKey(code)) {
            row.put("enabled", bool(enabledOverrides.get(code), true));
        }
    }

    private void applyEnabledRows(Map<String, Object> job, String field, Map<String, Object> enabledOverrides) {
        Object raw = job.get(field);
        if (!(raw instanceof List<?> list)) {
            return;
        }
        List<Map<String, Object>> next = new ArrayList<>();
        for (Object item : list) {
            if (item instanceof Map<?, ?> map) {
                Map<String, Object> row = new LinkedHashMap<>(cast(map));
                applyEnabled(row, text(row.get("code")), enabledOverrides);
                next.add(row);
            }
        }
        job.put(field, next);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> overrideMap(Object raw) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (raw instanceof Map<?, ?> map) {
            map.forEach((k, v) -> {
                if (k != null && v != null) {
                    out.put(String.valueOf(k).trim().toUpperCase(), v);
                }
            });
        }
        return out;
    }

    private Map<String, Map<String, Object>> indexCategories(Map<String, Object> catalog) {
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        for (Map<String, Object> category : categories(catalog)) {
            out.put(text(category.get("code")), category);
        }
        return out;
    }

    private Map<String, Map<String, Object>> indexJobs(Map<String, Object> catalog) {
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        for (Map<String, Object> category : categories(catalog)) {
            for (Map<String, Object> job : jobs(category)) {
                out.put(text(job.get("code")), job);
            }
        }
        return out;
    }

    private Map<String, Map<String, Object>> indexNested(Map<String, Object> catalog, String field) {
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        for (Map<String, Object> category : categories(catalog)) {
            for (Map<String, Object> job : jobs(category)) {
                Object raw = job.get(field);
                if (!(raw instanceof List<?> list)) {
                    continue;
                }
                for (Object item : list) {
                    if (item instanceof Map<?, ?> map) {
                        Map<String, Object> row = cast(map);
                        out.put(text(row.get("code")), row);
                    }
                }
            }
        }
        return out;
    }

    private void overlay(Map<String, Object> target, Map<String, Object> source, String... fields) {
        for (String field : fields) {
            if (source.containsKey(field) && source.get(field) != null) {
                target.put(field, source.get(field));
            }
        }
    }

    private List<Map<String, Object>> enabledOnly(List<Map<String, Object>> rows) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            if (bool(row.get("enabled"), true)) {
                out.add(row);
            }
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> categories(Map<String, Object> catalog) {
        return listOfMaps(catalog == null ? null : catalog.get("categories"));
    }

    private List<Map<String, Object>> jobs(Map<String, Object> category) {
        return listOfMaps(category.get("subJobs"));
    }

    private List<Map<String, Object>> options(Map<String, Object> job) {
        return listOfMaps(job.get("options"));
    }

    private List<Map<String, Object>> rateCard(Map<String, Object> job) {
        return listOfMaps(job.get("rateCard"));
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> listOfMaps(Object raw) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (raw instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof Map<?, ?> map) {
                    out.add(cast(map));
                }
            }
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> cast(Map<?, ?> map) {
        return (Map<String, Object>) map;
    }

    private void requireTown(UUID townId) {
        if (townId == null || !townRepository.existsById(townId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Town not found");
        }
    }

    private static String text(Object value) {
        return value == null ? "" : String.valueOf(value).trim().toUpperCase();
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

    public record PriceItem(String code, BigDecimal price, Boolean enabled, boolean inherit) {
    }
}
