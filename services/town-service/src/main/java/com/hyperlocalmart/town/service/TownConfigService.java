package com.hyperlocalmart.town.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.town.dto.request.PatchTownFeatureFlagsRequest;
import com.hyperlocalmart.town.dto.request.PatchTownDriverHireRequest;
import com.hyperlocalmart.town.dto.request.UpdateTownConfigRequest;
import com.hyperlocalmart.town.dto.response.TownOperationalConfigResponse;
import com.hyperlocalmart.town.dto.response.TownShopSettingsResponse;
import com.hyperlocalmart.town.entity.PlatformDriverHireSettings;
import com.hyperlocalmart.town.entity.PlatformHomeServicesSettings;
import com.hyperlocalmart.town.entity.TownConfig;
import com.hyperlocalmart.town.repository.TownConfigRepository;
import com.hyperlocalmart.town.repository.TownRepository;
import com.hyperlocalmart.town.scratch.ScratchPrepayModeFilter;
import com.hyperlocalmart.town.scratch.ScratchServiceKind;
import com.hyperlocalmart.town.scratch.ScratchServiceRules;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class TownConfigService {

    private static final String OPERATIONAL_KEY = "operational";
    private static final BigDecimal DEFAULT_MIN_ORDER = new BigDecimal("199");
    private static final String DEFAULT_THEME_COLOR = "#009111";
    private static final String MODE_DEFAULT = "DEFAULT";
    private static final String MODE_SLAB = "SLAB";
    private static final String DEFAULT_WINDOW_START = "17:00";
    private static final String DEFAULT_WINDOW_END = "19:00";
    private static final Pattern WINDOW_HHMM = Pattern.compile("^([01]\\d|2[0-3]):[0-5]\\d$");
    private static final BigDecimal DEFAULT_SCRATCH_MIN = new BigDecimal("10.00");
    private static final BigDecimal DEFAULT_SCRATCH_MAX = new BigDecimal("50.00");
    private static final BigDecimal DEFAULT_SCRATCH_Z = new BigDecimal("499.00");

    private final TownConfigRepository townConfigRepository;
    private final TownRepository townRepository;
    private final PlatformSettingsService platformSettingsService;
    private final PlatformDriverHireSettingsService platformDriverHireSettingsService;
    private final PlatformHomeServicesSettingsService platformHomeServicesSettingsService;
    private final AdminAuditor adminAuditService;
    private final TownVendorAgentDeliveryConfigService townVendorAgentDeliveryConfigService;

    @Transactional(readOnly = true)
    public TownOperationalConfigResponse getOperationalConfig(UUID townId) {
        return townConfigRepository
                .findFirstByTownIdAndConfigKeyAndEffectiveToIsNullOrderByEffectiveFromDesc(townId, OPERATIONAL_KEY)
                .map(this::toOperational)
                .orElseGet(this::defaultOperational);
    }

    /**
     * Ensures every new town has an operational config row (min order, etc.)
     * so N-town launches do not rely on seed data for one pilot town.
     */
    @Transactional
    public void ensureDefaultOperationalConfig(UUID townId) {
        boolean exists = townConfigRepository
                .findFirstByTownIdAndConfigKeyAndEffectiveToIsNullOrderByEffectiveFromDesc(townId, OPERATIONAL_KEY)
                .isPresent();
        if (exists) {
            return;
        }
        Map<String, Object> value = defaultConfigValue();
        Instant now = Instant.now();
        TownConfig config = TownConfig.builder()
                .townId(townId)
                .configKey(OPERATIONAL_KEY)
                .configValue(value)
                .effectiveFrom(now)
                .createdAt(now)
                .updatedAt(now)
                .build();
        townConfigRepository.save(config);
    }

    @Transactional
    public TownOperationalConfigResponse updateOperationalConfig(UUID townId, UpdateTownConfigRequest request) {
        return updateOperationalConfig(townId, request, null);
    }

    @Transactional
    public TownOperationalConfigResponse updateOperationalConfig(
            UUID townId, UpdateTownConfigRequest request, UUID actorId) {
        if (!townRepository.existsById(townId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Town not found");
        }
        ensureDefaultOperationalConfig(townId);

        TownConfig config = townConfigRepository
                .findFirstByTownIdAndConfigKeyAndEffectiveToIsNullOrderByEffectiveFromDesc(townId, OPERATIONAL_KEY)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Town config not found"));

        Map<String, Object> before = config.getConfigValue() != null
                ? new LinkedHashMap<>(config.getConfigValue()) : defaultConfigValue();
        Map<String, Object> value = new LinkedHashMap<>(before);

        if (request.getMinOrderValue() != null) {
            if (request.getMinOrderValue().compareTo(BigDecimal.ZERO) < 0) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "minOrderValue must be >= 0");
            }
            value.put("minOrderValue", request.getMinOrderValue().setScale(2, RoundingMode.HALF_UP));
        }

        String mode = request.getDeliveryMode() != null
                ? request.getDeliveryMode().trim().toUpperCase()
                : String.valueOf(value.getOrDefault("deliveryMode", MODE_DEFAULT));
        if (!MODE_DEFAULT.equals(mode) && !MODE_SLAB.equals(mode)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "deliveryMode must be DEFAULT or SLAB");
        }
        value.put("deliveryMode", mode);

        List<Map<String, Object>> slabs = normalizeSlabs(request.getDeliverySlabs(), mode);
        value.put("deliverySlabs", slabs);

        if (request.getThemeColor() != null) {
            value.put("themeColor", normalizeThemeColor(request.getThemeColor()));
        }
        if (request.getBestDealsEnabled() != null) {
            value.put("bestDealsEnabled", request.getBestDealsEnabled());
        }
        if (request.getDealPrices() != null) {
            value.put("dealPrices", normalizeDealPrices(request.getDealPrices()));
        }
        if (request.getPlatformFee() != null) {
            value.put("platformFee", normalizePlatformFee(request.getPlatformFee()));
        }
        applyScratchCard(value, request);
        if (request.getBuyerMembershipEnabled() != null) {
            value.put("buyerMembershipEnabled", request.getBuyerMembershipEnabled());
        }
        applyPaymentSettings(value, request);
        applyDeliveryWindow(value, request);
        if (request.getLaundryEnabled() != null) {
            value.put("laundryEnabled", request.getLaundryEnabled());
        }
        if (request.getBeautyEnabled() != null) {
            value.put("beautyEnabled", request.getBeautyEnabled());
        }
        applyDiagnosticsSettings(value, request);
        applyHomeServicesSettings(value, request);
        if (request.getFoodDeliveryEnabled() != null) {
            value.put("foodDeliveryEnabled", request.getFoodDeliveryEnabled());
        }
        if (request.getDriverHireEnabled() != null) {
            value.put("driverHireEnabled", request.getDriverHireEnabled());
        }
        if (request.getDriverHireBookingFee() != null) {
            value.put("driverHireBookingFee", normalizePlatformFee(request.getDriverHireBookingFee()));
        }
        if (request.getDriverHireDriverBookingFee() != null) {
            value.put("driverHireDriverBookingFee", normalizePlatformFee(request.getDriverHireDriverBookingFee()));
        }
        if (request.getDriverHireMonthlySubscriptionAmount() != null) {
            value.put(
                    "driverHireMonthlySubscriptionAmount",
                    normalizePlatformFee(request.getDriverHireMonthlySubscriptionAmount()));
        }
        if (request.getDriverHireYearlySubscriptionAmount() != null) {
            value.put(
                    "driverHireYearlySubscriptionAmount",
                    normalizePlatformFee(request.getDriverHireYearlySubscriptionAmount()));
        }
        if (request.getGroceryEnabled() != null) {
            value.put("groceryEnabled", request.getGroceryEnabled());
        }
        applyBeautyPaymentSettings(value, request);
        if (request.getBuyerCancelOrderEnabled() != null) {
            value.put("buyerCancelOrderEnabled", request.getBuyerCancelOrderEnabled());
        }
        if (request.getBuyerCancelItemsEnabled() != null) {
            value.put("buyerCancelItemsEnabled", request.getBuyerCancelItemsEnabled());
        }
        if (request.getHubHeavyBagItemWarningThreshold() != null) {
            value.put(
                    "hubHeavyBagItemWarningThreshold",
                    normalizeHeavyBagItemWarningThreshold(request.getHubHeavyBagItemWarningThreshold()));
        }

        config.setConfigValue(value);
        config.setUpdatedAt(Instant.now());
        townConfigRepository.save(config);
        String townName = townRepository.findById(townId)
                .map(town -> town.getDisplayName() != null ? town.getDisplayName() : town.getName())
                .orElse("Town");
        adminAuditService.record(
                "town-settings",
                "UPDATE_TOWN_SETTINGS",
                settingsChangeSummary(townName, before, value),
                actorId,
                "SUPER_ADMIN",
                townId,
                "TOWN_CONFIG",
                config.getId(),
                before,
                value);
        return toOperational(config);
    }

    @Transactional
    public TownOperationalConfigResponse patchDriverHirePricing(
            UUID townId, PatchTownDriverHireRequest request, UUID actorId) {
        if (!townRepository.existsById(townId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Town not found");
        }
        if (request.getDriverHireBookingFee() == null
                && request.getDriverHireDriverBookingFee() == null
                && request.getDriverHireMonthlySubscriptionAmount() == null
                && request.getDriverHireYearlySubscriptionAmount() == null
                && request.getDriverHireSearchRingKm() == null
                && request.getDriverHireSearchMaxRadiusKm() == null
                && request.getDriverHireSecurityDepositAmount() == null
                && request.getDriverHireNoShowPenaltyAmount() == null
                && request.getDriverHireNoShowGraceMinutes() == null
                && request.getDriverHireDutyReminderMinutesBefore() == null
                && request.getDriverHireRouteAvgSpeedKmh() == null
                && request.getDriverHireRouteFeasibilityBufferHours() == null
                && request.getDriverHireAcceptRechargePlansUsePlatformDefault() == null
                && request.getDriverHireAcceptRechargePlans() == null
                && request.getDriverHireSubscriptionModeUsePlatformDefault() == null
                && request.getDriverHireSubscriptionModeEnabled() == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "No driver hire pricing fields to update");
        }
        ensureDefaultOperationalConfig(townId);
        TownConfig config = townConfigRepository
                .findFirstByTownIdAndConfigKeyAndEffectiveToIsNullOrderByEffectiveFromDesc(townId, OPERATIONAL_KEY)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Town config not found"));
        Map<String, Object> before = config.getConfigValue() != null
                ? new LinkedHashMap<>(config.getConfigValue()) : defaultConfigValue();
        Map<String, Object> value = new LinkedHashMap<>(before);
        if (request.getDriverHireBookingFee() != null) {
            value.put("driverHireBookingFee", normalizePlatformFee(request.getDriverHireBookingFee()));
        }
        if (request.getDriverHireDriverBookingFee() != null) {
            value.put("driverHireDriverBookingFee", normalizePlatformFee(request.getDriverHireDriverBookingFee()));
        }
        if (request.getDriverHireMonthlySubscriptionAmount() != null) {
            value.put(
                    "driverHireMonthlySubscriptionAmount",
                    normalizePlatformFee(request.getDriverHireMonthlySubscriptionAmount()));
        }
        if (request.getDriverHireYearlySubscriptionAmount() != null) {
            value.put(
                    "driverHireYearlySubscriptionAmount",
                    normalizePlatformFee(request.getDriverHireYearlySubscriptionAmount()));
        }
        if (request.getDriverHireSearchRingKm() != null) {
            value.put("driverHireSearchRingKm", normalizeSearchKm(request.getDriverHireSearchRingKm()));
        }
        if (request.getDriverHireSearchMaxRadiusKm() != null) {
            value.put("driverHireSearchMaxRadiusKm", normalizeSearchKm(request.getDriverHireSearchMaxRadiusKm()));
        }
        if (request.getDriverHireSecurityDepositAmount() != null) {
            value.put(
                    "driverHireSecurityDepositAmount",
                    normalizePlatformFee(request.getDriverHireSecurityDepositAmount()));
        }
        if (request.getDriverHireNoShowPenaltyAmount() != null) {
            value.put(
                    "driverHireNoShowPenaltyAmount",
                    normalizePlatformFee(request.getDriverHireNoShowPenaltyAmount()));
        }
        if (request.getDriverHireNoShowGraceMinutes() != null) {
            value.put("driverHireNoShowGraceMinutes", request.getDriverHireNoShowGraceMinutes());
        }
        if (request.getDriverHireDutyReminderMinutesBefore() != null) {
            value.put("driverHireDutyReminderMinutesBefore", request.getDriverHireDutyReminderMinutesBefore());
        }
        if (request.getDriverHireRouteAvgSpeedKmh() != null) {
            value.put("driverHireRouteAvgSpeedKmh", normalizeRouteSpeed(request.getDriverHireRouteAvgSpeedKmh()));
        }
        if (request.getDriverHireRouteFeasibilityBufferHours() != null) {
            value.put(
                    "driverHireRouteFeasibilityBufferHours",
                    normalizeRouteBufferHours(request.getDriverHireRouteFeasibilityBufferHours()));
        }
        if (request.getDriverHireAcceptRechargePlansUsePlatformDefault() != null) {
            value.put(
                    "driverHireAcceptRechargePlansUsePlatformDefault",
                    request.getDriverHireAcceptRechargePlansUsePlatformDefault());
        }
        if (request.getDriverHireAcceptRechargePlans() != null) {
            boolean usePlatform = request.getDriverHireAcceptRechargePlansUsePlatformDefault() != null
                    ? request.getDriverHireAcceptRechargePlansUsePlatformDefault()
                    : DriverHireAcceptRechargePlanSupport.readUsePlatformDefault(value);
            List<com.hyperlocalmart.town.dto.DriverHireAcceptRechargePlan> normalized =
                    DriverHireAcceptRechargePlanSupport.normalizeForSave(
                            request.getDriverHireAcceptRechargePlans(), !usePlatform);
            value.put(
                    "driverHireAcceptRechargePlans",
                    DriverHireAcceptRechargePlanSupport.toConfigMaps(normalized));
        }
        if (request.getDriverHireSubscriptionModeUsePlatformDefault() != null) {
            value.put(
                    "driverHireSubscriptionModeUsePlatformDefault",
                    request.getDriverHireSubscriptionModeUsePlatformDefault());
        }
        if (request.getDriverHireSubscriptionModeEnabled() != null) {
            value.put("driverHireSubscriptionModeEnabled", request.getDriverHireSubscriptionModeEnabled());
        }
        config.setConfigValue(new LinkedHashMap<>(value));
        config.setUpdatedAt(Instant.now());
        townConfigRepository.save(config);
        String townName = townRepository.findById(townId)
                .map(town -> town.getDisplayName() != null ? town.getDisplayName() : town.getName())
                .orElse("Town");
        adminAuditService.record(
                "town-settings",
                "PATCH_TOWN_DRIVER_HIRE",
                settingsChangeSummary(townName, before, value),
                actorId,
                "SUPER_ADMIN",
                townId,
                "TOWN_CONFIG",
                config.getId(),
                before,
                value);
        return toOperational(config);
    }

    @Transactional
    public TownOperationalConfigResponse patchFeatureFlags(
            UUID townId, PatchTownFeatureFlagsRequest request, UUID actorId) {
        if (!townRepository.existsById(townId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Town not found");
        }
        if (request.getLaundryEnabled() == null && request.getBeautyEnabled() == null
                && request.getDiagnosticsEnabled() == null
                && request.getFoodDeliveryEnabled() == null
                && request.getDriverHireEnabled() == null
                && request.getGroceryEnabled() == null
                && request.getDiagnosticsPlatformFeeFlat() == null
                && request.getDiagnosticsCodEnabled() == null
                && request.getDiagnosticsCodSurchargeAmount() == null
                && request.getHomeServicesEnabled() == null
                && request.getHomeServicesCodEnabled() == null
                && request.getHomeServicesUpiEnabled() == null
                && request.getHomeServicesPlatformFeeFlat() == null
                && request.getHomeServicesBookingFeeFlat() == null
                && request.getHomeServicesCodSurchargeAmount() == null
                && request.getServicesFreeCancelBeforeTravel() == null
                && request.getHomeServicesHubWalkInEnabled() == null
                && request.getHomeServicesFemaleHelperEnabled() == null
                && request.getHubTechnicianRosterEnabled() == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "No feature flags to update");
        }
        ensureDefaultOperationalConfig(townId);
        TownConfig config = townConfigRepository
                .findFirstByTownIdAndConfigKeyAndEffectiveToIsNullOrderByEffectiveFromDesc(townId, OPERATIONAL_KEY)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Town config not found"));
        Map<String, Object> before = config.getConfigValue() != null
                ? new LinkedHashMap<>(config.getConfigValue()) : defaultConfigValue();
        Map<String, Object> value = new LinkedHashMap<>(before);
        if (request.getLaundryEnabled() != null) {
            value.put("laundryEnabled", request.getLaundryEnabled());
        }
        if (request.getBeautyEnabled() != null) {
            value.put("beautyEnabled", request.getBeautyEnabled());
        }
        if (request.getDiagnosticsEnabled() != null) {
            value.put("diagnosticsEnabled", request.getDiagnosticsEnabled());
        }
        if (request.getFoodDeliveryEnabled() != null) {
            value.put("foodDeliveryEnabled", request.getFoodDeliveryEnabled());
        }
        if (request.getDriverHireEnabled() != null) {
            value.put("driverHireEnabled", request.getDriverHireEnabled());
        }
        if (request.getGroceryEnabled() != null) {
            value.put("groceryEnabled", request.getGroceryEnabled());
        }
        UpdateTownConfigRequest mapped = toUpdateRequest(request);
        applyDiagnosticsSettings(value, mapped);
        applyHomeServicesSettings(value, mapped);
        config.setConfigValue(value);
        config.setUpdatedAt(Instant.now());
        townConfigRepository.save(config);
        String townName = townRepository.findById(townId)
                .map(town -> town.getDisplayName() != null ? town.getDisplayName() : town.getName())
                .orElse("Town");
        adminAuditService.record(
                "town-settings",
                "PATCH_TOWN_FEATURES",
                settingsChangeSummary(townName, before, value),
                actorId,
                "SUPER_ADMIN",
                townId,
                "TOWN_CONFIG",
                config.getId(),
                before,
                value);
        return toOperational(config);
    }

    /**
     * Resolve delivery fee for a town + order value.
     * DEFAULT → platform flat fee; SLAB → matching slab (fallback platform).
     */
    @Transactional(readOnly = true)
    public Map<String, Object> resolveDeliveryFee(UUID townId, BigDecimal orderValue) {
        TownOperationalConfigResponse config = getOperationalConfig(townId);
        BigDecimal platformDeliveryFee = platformSettingsService.resolveDeliveryFee();
        BigDecimal buyerPlatformFee = config.getPlatformFee() == null ? BigDecimal.ZERO : config.getPlatformFee();
        BigDecimal value = orderValue == null ? BigDecimal.ZERO : orderValue.max(BigDecimal.ZERO);

        if (MODE_SLAB.equalsIgnoreCase(config.getDeliveryMode())
                && config.getDeliverySlabs() != null
                && !config.getDeliverySlabs().isEmpty()) {
            BigDecimal currentFee = platformDeliveryFee;
            boolean matched = false;
            for (TownOperationalConfigResponse.DeliverySlabResponse slab : config.getDeliverySlabs()) {
                BigDecimal min = slab.getMinOrderValue() == null ? BigDecimal.ZERO : slab.getMinOrderValue();
                BigDecimal max = slab.getMaxOrderValue();
                boolean geMin = value.compareTo(min) >= 0;
                boolean ltMax = max == null || value.compareTo(max) <= 0;
                if (geMin && ltMax) {
                    currentFee = slab.getDeliveryFee() == null ? platformDeliveryFee : slab.getDeliveryFee();
                    matched = true;
                    break;
                }
            }
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("deliveryFee", currentFee);
            result.put("platformFee", buyerPlatformFee);
            result.put("deliveryMode", MODE_SLAB);
            result.put("source", matched ? "TOWN_SLAB" : "PLATFORM_FALLBACK");
            putCheaperDeliveryHint(result, config.getDeliverySlabs(), value, currentFee, platformDeliveryFee);
            return result;
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("deliveryFee", platformDeliveryFee);
        result.put("platformFee", buyerPlatformFee);
        result.put("deliveryMode", MODE_DEFAULT);
        result.put("source", "PLATFORM_DEFAULT");
        return result;
    }

    /**
     * Buyer nudge: nearest slab whose fee is strictly lower than the current fee.
     */
    private static void putCheaperDeliveryHint(
            Map<String, Object> result,
            List<TownOperationalConfigResponse.DeliverySlabResponse> slabs,
            BigDecimal cartValue,
            BigDecimal currentFee,
            BigDecimal platformDeliveryFee) {
        TownOperationalConfigResponse.DeliverySlabResponse target = null;
        for (TownOperationalConfigResponse.DeliverySlabResponse slab : slabs) {
            BigDecimal min = slab.getMinOrderValue() == null ? BigDecimal.ZERO : slab.getMinOrderValue();
            BigDecimal fee = slab.getDeliveryFee() == null ? platformDeliveryFee : slab.getDeliveryFee();
            if (fee.compareTo(currentFee) >= 0) {
                continue;
            }
            if (cartValue.compareTo(min) >= 0) {
                continue;
            }
            if (target == null) {
                target = slab;
                continue;
            }
            BigDecimal targetFee = target.getDeliveryFee() == null ? platformDeliveryFee : target.getDeliveryFee();
            BigDecimal targetMin = target.getMinOrderValue() == null ? BigDecimal.ZERO : target.getMinOrderValue();
            int closer = min.compareTo(targetMin);
            if (closer < 0 || (closer == 0 && fee.compareTo(targetFee) < 0)) {
                target = slab;
            }
        }
        if (target == null) {
            return;
        }
        BigDecimal min = target.getMinOrderValue() == null ? BigDecimal.ZERO : target.getMinOrderValue();
        BigDecimal fee = target.getDeliveryFee() == null ? platformDeliveryFee : target.getDeliveryFee();
        BigDecimal addMore = min.subtract(cartValue).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
        if (addMore.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        result.put("addMoreForCheaperDelivery", addMore);
        result.put("nextDeliveryFee", fee.setScale(2, RoundingMode.HALF_UP));
        result.put("nextDeliveryAtOrderValue", min.setScale(2, RoundingMode.HALF_UP));
    }

    private List<Map<String, Object>> normalizeSlabs(
            List<UpdateTownConfigRequest.DeliverySlabRequest> input,
            String mode) {
        if (!MODE_SLAB.equals(mode)) {
            return List.of();
        }
        if (input == null || input.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Add at least one delivery slab for SLAB mode");
        }

        List<UpdateTownConfigRequest.DeliverySlabRequest> sorted = new ArrayList<>(input);
        sorted.sort(Comparator.comparing(
                s -> s.getMinOrderValue() == null ? BigDecimal.ZERO : s.getMinOrderValue()));

        List<Map<String, Object>> out = new ArrayList<>();
        BigDecimal prevMax = null;
        for (int i = 0; i < sorted.size(); i++) {
            UpdateTownConfigRequest.DeliverySlabRequest slab = sorted.get(i);
            BigDecimal min = slab.getMinOrderValue() == null ? BigDecimal.ZERO : slab.getMinOrderValue();
            BigDecimal max = slab.getMaxOrderValue();
            BigDecimal fee = slab.getDeliveryFee();
            if (fee == null || fee.compareTo(BigDecimal.ZERO) < 0) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Each slab needs a deliveryFee >= 0");
            }
            if (min.compareTo(BigDecimal.ZERO) < 0) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Slab minOrderValue must be >= 0");
            }
            if (max != null && max.compareTo(min) < 0) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Slab maxOrderValue must be >= minOrderValue");
            }
            if (i == sorted.size() - 1 && max != null) {
                // allow last slab to have max, or open-ended — either is fine
            }
            if (prevMax != null && min.compareTo(prevMax) <= 0) {
                // soft overlap check: next min should be > previous max when previous has max
                // allow equality at boundary (e.g. 0-499, 500-null)
                if (min.compareTo(prevMax) < 0) {
                    throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Delivery slabs overlap");
                }
            }
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("minOrderValue", min.setScale(2, RoundingMode.HALF_UP));
            row.put("maxOrderValue", max == null ? null : max.setScale(2, RoundingMode.HALF_UP));
            row.put("deliveryFee", fee.setScale(2, RoundingMode.HALF_UP));
            out.add(row);
            prevMax = max;
        }
        return out;
    }

    private TownOperationalConfigResponse defaultOperational() {
        return TownOperationalConfigResponse.builder()
                .minOrderValue(DEFAULT_MIN_ORDER)
                .deliveryMode(MODE_DEFAULT)
                .deliverySlabs(List.of())
                .themeColor(DEFAULT_THEME_COLOR)
                .bestDealsEnabled(true)
                .dealPrices(defaultDealPrices())
                .platformFee(BigDecimal.ZERO)
                .scratchCardEnabled(false)
                .scratchRewardMin(DEFAULT_SCRATCH_MIN)
                .scratchRewardMax(DEFAULT_SCRATCH_MAX)
                .scratchMinGoodsAmount(DEFAULT_SCRATCH_Z)
                .buyerMembershipEnabled(true)
                .codEnabled(true)
                .upiEnabled(true)
                .codCharge(BigDecimal.ZERO)
                .deliveryWindowStart(DEFAULT_WINDOW_START)
                .deliveryWindowEnd(DEFAULT_WINDOW_END)
                .laundryEnabled(false)
                .beautyEnabled(false)
                .buyerCancelOrderEnabled(true)
                .buyerCancelItemsEnabled(true)
                .hubHeavyBagItemWarningThreshold(8)
                .build();
    }

    /** Effective buyer cancel flags (platform AND town). */
    @Transactional(readOnly = true)
    public Map<String, Object> buyerCancelPolicy(UUID townId) {
        TownOperationalConfigResponse cfg = getOperationalConfig(townId);
        boolean cancelOrder = platformSettingsService.buyerCancelOrderEnabled() && cfg.isBuyerCancelOrderEnabled();
        boolean cancelItems = platformSettingsService.buyerCancelItemsEnabled() && cfg.isBuyerCancelItemsEnabled();
        return Map.of(
                "cancelOrderEnabled", cancelOrder,
                "cancelItemsEnabled", cancelItems);
    }

    private Map<String, Object> defaultConfigValue() {
        Map<String, Object> value = new LinkedHashMap<>();
        value.put("minOrderValue", DEFAULT_MIN_ORDER);
        value.put("deliveryMode", MODE_DEFAULT);
        value.put("deliverySlabs", List.of());
        value.put("readyForPickupAlertHours", 1);
        value.put("refundWorkingDays", 5);
        value.put("maxSmsPerOrder", 6);
        value.put("quietHours", Map.of("start", "22:00", "end", "08:00"));
        value.put("themeColor", DEFAULT_THEME_COLOR);
        value.put("bestDealsEnabled", true);
        value.put("dealPrices", defaultDealPrices());
        value.put("platformFee", BigDecimal.ZERO);
        value.put("scratchCardEnabled", false);
        value.put("scratchRewardMin", DEFAULT_SCRATCH_MIN);
        value.put("scratchRewardMax", DEFAULT_SCRATCH_MAX);
        value.put("scratchMinGoodsAmount", DEFAULT_SCRATCH_Z);
        value.put("buyerMembershipEnabled", true);
        value.put("codEnabled", true);
        value.put("upiEnabled", true);
        value.put("codCharge", BigDecimal.ZERO);
        value.put("deliveryWindowStart", DEFAULT_WINDOW_START);
        value.put("deliveryWindowEnd", DEFAULT_WINDOW_END);
        value.put("laundryEnabled", false);
        value.put("beautyEnabled", false);
        value.put("diagnosticsEnabled", false);
        value.put("foodDeliveryEnabled", false);
        value.put("groceryEnabled", true);
        value.put("diagnosticsPlatformFeeFlat", BigDecimal.ZERO);
        value.put("diagnosticsCodEnabled", true);
        value.put("diagnosticsCodSurchargeAmount", BigDecimal.ZERO);
        value.put("buyerCancelOrderEnabled", true);
        value.put("buyerCancelItemsEnabled", true);
        value.put("hubHeavyBagItemWarningThreshold", 8);
        return value;
    }

    private static void applyDeliveryWindow(Map<String, Object> value, UpdateTownConfigRequest request) {
        if (request.getDeliveryWindowStart() == null && request.getDeliveryWindowEnd() == null) {
            return;
        }
        String start = requireWindow(request.getDeliveryWindowStart(), "Delivery window start");
        String end = requireWindow(request.getDeliveryWindowEnd(), "Delivery window end");
        if (start.compareTo(end) >= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Delivery window start must be before the end");
        }
        value.put("deliveryWindowStart", start);
        value.put("deliveryWindowEnd", end);
    }

    private static String requireWindow(String raw, String label) {
        String value = raw == null ? "" : raw.trim();
        if (value.length() >= 5) {
            value = value.substring(0, 5);
        }
        if (!WINDOW_HHMM.matcher(value).matches()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, label + " must be a time like 17:00");
        }
        return value;
    }

    private static String readWindow(Map<String, Object> value, String key, String fallback) {
        if (value == null || value.get(key) == null) {
            return fallback;
        }
        String raw = String.valueOf(value.get(key)).trim();
        return WINDOW_HHMM.matcher(raw).matches() ? raw : fallback;
    }

    private DriverHireSearchRadius searchRadiusForOperational(TownConfig config) {
        return resolveDriverHireSearchRadius(config.getTownId());
    }

    private BigDecimal normalizeSearchKm(BigDecimal value) {
        if (value == null || value.compareTo(BigDecimal.ZERO) <= 0) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    private TownOperationalConfigResponse toOperational(TownConfig config) {
        Map<String, Object> value = config.getConfigValue();
        Object minOrder = value != null ? value.get("minOrderValue") : null;
        BigDecimal minOrderValue = minOrder instanceof Number number
                ? BigDecimal.valueOf(number.doubleValue())
                : DEFAULT_MIN_ORDER;

        String mode = MODE_DEFAULT;
        if (value != null && value.get("deliveryMode") != null) {
            mode = String.valueOf(value.get("deliveryMode")).trim().toUpperCase();
            if (!MODE_SLAB.equals(mode)) {
                mode = MODE_DEFAULT;
            }
        }

        List<TownOperationalConfigResponse.DeliverySlabResponse> slabs = new ArrayList<>();
        if (value != null && value.get("deliverySlabs") instanceof List<?> rawList) {
            for (Object item : rawList) {
                if (!(item instanceof Map<?, ?> map)) continue;
                slabs.add(TownOperationalConfigResponse.DeliverySlabResponse.builder()
                        .minOrderValue(asDecimal(map.get("minOrderValue")))
                        .maxOrderValue(asDecimal(map.get("maxOrderValue")))
                        .deliveryFee(asDecimal(map.get("deliveryFee")))
                        .build());
            }
        }

        Map<String, ScratchServiceRules.Rule> scratchRules = ScratchServiceRules.read(value);
        Map<String, TownOperationalConfigResponse.ScratchServiceRuleResponse> scratchByService = new LinkedHashMap<>();
        for (Map.Entry<String, ScratchServiceRules.Rule> entry : scratchRules.entrySet()) {
            ScratchServiceRules.Rule rule = entry.getValue();
            scratchByService.put(entry.getKey(), TownOperationalConfigResponse.ScratchServiceRuleResponse.builder()
                    .enabled(rule.enabled())
                    .rewardMin(rule.rewardMin())
                    .rewardMax(rule.rewardMax())
                    .minOrderAmount(rule.minOrderAmount())
                    .prepayModeFilter(rule.prepayModeFilter().name())
                    .issueAfterRating(rule.issueAfterRating())
                    .partialPrepayEnabled(rule.partialPrepayEnabled())
                    .partialRewardMin(rule.partialRewardMin())
                    .partialRewardMax(rule.partialRewardMax())
                    .partialMinPrepayAmount(rule.partialMinPrepayAmount())
                    .rewardDisplayMax(rule.rewardDisplayMax())
                    .partialRewardDisplayMax(rule.partialRewardDisplayMax())
                    .build());
        }
        ScratchServiceRules.Rule groceryScratch = scratchRules.get(ScratchServiceKind.GROCERY.name());

        return TownOperationalConfigResponse.builder()
                .minOrderValue(minOrderValue)
                .deliveryMode(mode)
                .deliverySlabs(slabs)
                .themeColor(readThemeColor(value))
                .bestDealsEnabled(readBestDealsEnabled(value))
                .dealPrices(readDealPrices(value))
                .platformFee(readPlatformFee(value))
                .scratchCardEnabled(groceryScratch != null && groceryScratch.enabled())
                .scratchRewardMin(groceryScratch != null ? groceryScratch.rewardMin() : DEFAULT_SCRATCH_MIN)
                .scratchRewardMax(groceryScratch != null ? groceryScratch.rewardMax() : DEFAULT_SCRATCH_MAX)
                .scratchMinGoodsAmount(groceryScratch != null ? groceryScratch.minOrderAmount() : DEFAULT_SCRATCH_Z)
                .scratchByService(scratchByService)
                .buyerMembershipEnabled(readBuyerMembershipEnabled(value))
                .codEnabled(readCodEnabled(value))
                .upiEnabled(readUpiEnabled(value))
                .codCharge(readCodCharge(value))
                .deliveryWindowStart(readWindow(value, "deliveryWindowStart", DEFAULT_WINDOW_START))
                .deliveryWindowEnd(readWindow(value, "deliveryWindowEnd", DEFAULT_WINDOW_END))
                .laundryEnabled(readLaundryEnabled(value))
                .beautyEnabled(readBeautyEnabled(value))
                .diagnosticsEnabled(readDiagnosticsEnabled(value))
                .foodDeliveryEnabled(readFoodDeliveryEnabled(value))
                .driverHireEnabled(readDriverHireEnabled(value))
                .driverHireBookingFee(readDriverHireBookingFee(value))
                .driverHireDriverBookingFee(readDriverHireDriverBookingFee(value))
                .driverHireMonthlySubscriptionAmount(readDriverHireMonthlySubscriptionAmount(value))
                .driverHireYearlySubscriptionAmount(readDriverHireYearlySubscriptionAmount(value))
                .driverHireAcceptRechargePlansUsePlatformDefault(
                        DriverHireAcceptRechargePlanSupport.readUsePlatformDefault(value))
                .driverHireAcceptRechargePlans(readDriverHireAcceptRechargePlans(value))
                .driverHireEffectiveAcceptRechargePlans(resolveDriverHireAcceptRechargePlans(config))
                .driverHireSubscriptionModeUsePlatformDefault(readSubscriptionModeUsePlatformDefault(value))
                .driverHireSubscriptionModeEnabled(readNullableBoolean(value, "driverHireSubscriptionModeEnabled"))
                .driverHireSubscriptionModeEnabledResolved(resolveDriverHireSubscriptionModeEnabled(config))
                .driverHireSearchRingKm(searchRadiusForOperational(config).ringKm())
                .driverHireSearchMaxRadiusKm(searchRadiusForOperational(config).maxRadiusKm())
                .groceryEnabled(readGroceryEnabled(value))
                .diagnosticsPlatformFeeFlat(readDiagnosticsPlatformFeeFlat(value))
                .diagnosticsCodEnabled(readDiagnosticsCodEnabled(value))
                .diagnosticsCodSurchargeAmount(readDiagnosticsCodSurchargeAmount(value))
                .homeServicesEnabled(readNullableBoolean(value, "homeServicesEnabled"))
                .homeServicesCodEnabled(readNullableBoolean(value, "homeServicesCodEnabled"))
                .homeServicesUpiEnabled(readNullableBoolean(value, "homeServicesUpiEnabled"))
                .homeServicesPlatformFeeFlat(readNullablePlatformFee(value, "homeServicesPlatformFeeFlat"))
                .homeServicesBookingFeeFlat(readNullablePlatformFee(value, "homeServicesBookingFeeFlat"))
                .homeServicesLabourCommissionPercent(readNullablePercent(value, "homeServicesLabourCommissionPercent"))
                .homeServicesCodSurchargeAmount(readNullableCodCharge(value, "homeServicesCodSurchargeAmount"))
                .servicesFreeCancelBeforeTravel(readNullableBoolean(value, "servicesFreeCancelBeforeTravel"))
                .homeServicesHubWalkInEnabled(readNullableBoolean(value, "homeServicesHubWalkInEnabled"))
                .homeServicesFemaleHelperEnabled(readNullableBoolean(value, "homeServicesFemaleHelperEnabled"))
                .hubTechnicianRosterEnabled(readNullableBoolean(value, "hubTechnicianRosterEnabled"))
                .instaAssistBuyerCommissionPercent(readNullablePercent(value, "instaAssistBuyerCommissionPercent"))
                .instaAssistLabourCommissionPercent(readNullablePercent(value, "instaAssistLabourCommissionPercent"))
                .beautyMinPrepayAmount(readBeautyMinPrepayAmount(value))
                .beautyParlourPaymentFee(readBeautyParlourPaymentFee(value))
                .buyerCancelOrderEnabled(readBuyerCancelOrderEnabled(value))
                .buyerCancelItemsEnabled(readBuyerCancelItemsEnabled(value))
                .hubHeavyBagItemWarningThreshold(readHeavyBagItemWarningThreshold(value))
                .build();
    }

    /** Town driver subscription with platform defaults when town amounts are zero. */
    @Transactional(readOnly = true)
    public DriverHireSubscriptionPricing resolveDriverHireSubscriptionPricing(UUID townId) {
        TownOperationalConfigResponse cfg = getOperationalConfig(townId);
        BigDecimal monthly = cfg.getDriverHireMonthlySubscriptionAmount() == null
                ? BigDecimal.ZERO
                : cfg.getDriverHireMonthlySubscriptionAmount();
        BigDecimal yearly = cfg.getDriverHireYearlySubscriptionAmount() == null
                ? BigDecimal.ZERO
                : cfg.getDriverHireYearlySubscriptionAmount();
        var platform = platformDriverHireSettingsService.get();
        if (monthly.compareTo(BigDecimal.ZERO) <= 0 && platform != null
                && platform.getMonthlySubscriptionAmount() != null) {
            monthly = platform.getMonthlySubscriptionAmount();
        }
        if (yearly.compareTo(BigDecimal.ZERO) <= 0 && platform != null
                && platform.getYearlySubscriptionAmount() != null) {
            yearly = platform.getYearlySubscriptionAmount();
        }
        return new DriverHireSubscriptionPricing(
                monthly.setScale(2, RoundingMode.HALF_UP), yearly.setScale(2, RoundingMode.HALF_UP));
    }

    public record DriverHireSubscriptionPricing(BigDecimal monthly, BigDecimal yearly) {}

    @Transactional(readOnly = true)
    public List<com.hyperlocalmart.town.dto.DriverHireAcceptRechargePlan> resolveDriverHireAcceptRechargePlans(
            UUID townId) {
        TownConfig config = townConfigRepository
                .findFirstByTownIdAndConfigKeyAndEffectiveToIsNullOrderByEffectiveFromDesc(townId, OPERATIONAL_KEY)
                .orElse(null);
        return resolveDriverHireAcceptRechargePlans(config);
    }

    private List<com.hyperlocalmart.town.dto.DriverHireAcceptRechargePlan> resolveDriverHireAcceptRechargePlans(
            TownConfig config) {
        Map<String, Object> value = config != null && config.getConfigValue() != null
                ? config.getConfigValue()
                : defaultConfigValue();
        if (!DriverHireAcceptRechargePlanSupport.readUsePlatformDefault(value)) {
            List<com.hyperlocalmart.town.dto.DriverHireAcceptRechargePlan> townPlans =
                    readDriverHireAcceptRechargePlans(value);
            if (!townPlans.isEmpty()) {
                return DriverHireAcceptRechargePlanSupport.activeSorted(townPlans);
            }
        }
        return platformDriverHireSettingsService.platformAcceptRechargePlans();
    }

    private static List<com.hyperlocalmart.town.dto.DriverHireAcceptRechargePlan> readDriverHireAcceptRechargePlans(
            Map<String, Object> value) {
        if (value == null) {
            return List.of();
        }
        return DriverHireAcceptRechargePlanSupport.fromConfigValue(value.get("driverHireAcceptRechargePlans"));
    }

    @Transactional(readOnly = true)
    public boolean resolveDriverHireSubscriptionModeEnabled(UUID townId) {
        TownConfig config = townConfigRepository
                .findFirstByTownIdAndConfigKeyAndEffectiveToIsNullOrderByEffectiveFromDesc(townId, OPERATIONAL_KEY)
                .orElse(null);
        return resolveDriverHireSubscriptionModeEnabled(config);
    }

    private boolean resolveDriverHireSubscriptionModeEnabled(TownConfig config) {
        Map<String, Object> value = config != null && config.getConfigValue() != null
                ? config.getConfigValue()
                : defaultConfigValue();
        if (!readSubscriptionModeUsePlatformDefault(value)) {
            Boolean town = readNullableBoolean(value, "driverHireSubscriptionModeEnabled");
            if (town != null) {
                return town;
            }
        }
        PlatformDriverHireSettings platform = platformDriverHireSettingsService.get();
        return platform != null && platform.isSubscriptionModeEnabled();
    }

    private static boolean readSubscriptionModeUsePlatformDefault(Map<String, Object> value) {
        if (value == null) {
            return true;
        }
        Object raw = value.get("driverHireSubscriptionModeUsePlatformDefault");
        if (raw == null) {
            return true;
        }
        if (raw instanceof Boolean b) {
            return b;
        }
        return Boolean.parseBoolean(String.valueOf(raw));
    }

  /** Resolved driver search ring step and max radius (km) for hire-a-driver. */
    @Transactional(readOnly = true)
    public DriverHireSearchRadius resolveDriverHireSearchRadius(UUID townId) {
        if (!townRepository.existsById(townId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Town not found");
        }
        TownConfig config = townConfigRepository
                .findFirstByTownIdAndConfigKeyAndEffectiveToIsNullOrderByEffectiveFromDesc(townId, OPERATIONAL_KEY)
                .orElse(null);
        Map<String, Object> value = config != null && config.getConfigValue() != null
                ? config.getConfigValue()
                : Map.of();
        BigDecimal ring = readPositiveKmOverride(value, "driverHireSearchRingKm");
        BigDecimal max = readPositiveKmOverride(value, "driverHireSearchMaxRadiusKm");
        var platform = platformDriverHireSettingsService.get();
        if (ring == null) {
            ring = platform != null && platform.getSearchRingKm() != null
                    ? platform.getSearchRingKm()
                    : new BigDecimal("5");
        }
        if (max == null) {
            max = platform != null && platform.getSearchMaxRadiusKm() != null
                    ? platform.getSearchMaxRadiusKm()
                    : new BigDecimal("50");
        }
        if (max.compareTo(ring) < 0) {
            max = ring;
        }
        return new DriverHireSearchRadius(
                ring.setScale(2, RoundingMode.HALF_UP),
                max.setScale(2, RoundingMode.HALF_UP));
    }

    public record DriverHireSearchRadius(BigDecimal ringKm, BigDecimal maxRadiusKm) {}

    public record DriverHireDutyPolicy(
            BigDecimal securityDepositAmount,
            BigDecimal noShowPenaltyAmount,
            int noShowGraceMinutes,
            int dutyReminderMinutesBefore) {}

    @Transactional(readOnly = true)
    public DriverHireDutyPolicy resolveDriverHireDutyPolicy(UUID townId) {
        if (!townRepository.existsById(townId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Town not found");
        }
        TownConfig config = townConfigRepository
                .findFirstByTownIdAndConfigKeyAndEffectiveToIsNullOrderByEffectiveFromDesc(townId, OPERATIONAL_KEY)
                .orElse(null);
        Map<String, Object> value = config != null && config.getConfigValue() != null
                ? config.getConfigValue()
                : Map.of();
        var platform = platformDriverHireSettingsService.get();
        BigDecimal deposit = readPositiveMoneyOverride(value, "driverHireSecurityDepositAmount");
        BigDecimal penalty = readPositiveMoneyOverride(value, "driverHireNoShowPenaltyAmount");
        Integer grace = readPositiveIntOverride(value, "driverHireNoShowGraceMinutes");
        Integer reminder = readPositiveIntOverride(value, "driverHireDutyReminderMinutesBefore");
        if (deposit == null) {
            deposit = platform != null && platform.getSecurityDepositAmount() != null
                    ? platform.getSecurityDepositAmount()
                    : new BigDecimal("1000");
        }
        if (penalty == null) {
            penalty = platform != null && platform.getNoShowPenaltyAmount() != null
                    ? platform.getNoShowPenaltyAmount()
                    : new BigDecimal("500");
        }
        int graceMin = grace == null
                ? (platform != null ? platform.getNoShowGraceMinutes() : 90)
                : grace;
        int reminderMin = reminder == null
                ? (platform != null ? platform.getDutyReminderMinutesBefore() : 60)
                : reminder;
        return new DriverHireDutyPolicy(
                deposit.setScale(2, RoundingMode.HALF_UP),
                penalty.setScale(2, RoundingMode.HALF_UP),
                Math.min(Math.max(graceMin, 15), 24 * 60),
                Math.min(Math.max(reminderMin, 15), 24 * 60));
    }

    public record DriverHireRoutePolicy(BigDecimal routeAvgSpeedKmh, BigDecimal routeFeasibilityBufferHours) {}

    @Transactional(readOnly = true)
    public DriverHireRoutePolicy resolveDriverHireRoutePolicy(UUID townId) {
        if (!townRepository.existsById(townId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Town not found");
        }
        TownConfig config = townConfigRepository
                .findFirstByTownIdAndConfigKeyAndEffectiveToIsNullOrderByEffectiveFromDesc(townId, OPERATIONAL_KEY)
                .orElse(null);
        Map<String, Object> value = config != null && config.getConfigValue() != null
                ? config.getConfigValue()
                : Map.of();
        var platform = platformDriverHireSettingsService.get();
        BigDecimal speed = readPositiveKmOverride(value, "driverHireRouteAvgSpeedKmh");
        BigDecimal buffer = readPositiveKmOverride(value, "driverHireRouteFeasibilityBufferHours");
        if (speed == null) {
            speed = platform != null && platform.getRouteAvgSpeedKmh() != null
                    ? platform.getRouteAvgSpeedKmh()
                    : new BigDecimal("65");
        }
        if (buffer == null) {
            buffer = platform != null && platform.getRouteFeasibilityBufferHours() != null
                    ? platform.getRouteFeasibilityBufferHours()
                    : new BigDecimal("3");
        }
        return new DriverHireRoutePolicy(
                normalizeRouteSpeed(speed),
                normalizeRouteBufferHours(buffer));
    }

    private static BigDecimal normalizeRouteSpeed(BigDecimal value) {
        if (value == null || value.compareTo(BigDecimal.valueOf(20)) < 0) {
            return new BigDecimal("65").setScale(2, RoundingMode.HALF_UP);
        }
        return value.min(BigDecimal.valueOf(120)).setScale(2, RoundingMode.HALF_UP);
    }

    private static BigDecimal normalizeRouteBufferHours(BigDecimal value) {
        if (value == null || value.compareTo(BigDecimal.ZERO) < 0) {
            return new BigDecimal("3").setScale(2, RoundingMode.HALF_UP);
        }
        return value.min(BigDecimal.valueOf(24)).setScale(2, RoundingMode.HALF_UP);
    }

    private BigDecimal readPositiveMoneyOverride(Map<String, Object> value, String key) {
        BigDecimal n = readMoney(value, key, null);
        if (n == null || n.compareTo(BigDecimal.ZERO) <= 0) {
            return null;
        }
        return n;
    }

    private Integer readPositiveIntOverride(Map<String, Object> value, String key) {
        if (value == null || value.get(key) == null) {
            return null;
        }
        Object raw = value.get(key);
        if (raw instanceof Number n) {
            int v = n.intValue();
            return v > 0 ? v : null;
        }
        try {
            int v = Integer.parseInt(String.valueOf(raw).trim());
            return v > 0 ? v : null;
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private BigDecimal readPositiveKmOverride(Map<String, Object> value, String key) {
        if (value == null || value.get(key) == null) {
            return null;
        }
        BigDecimal n = readMoney(value, key, null);
        if (n == null || n.compareTo(BigDecimal.ZERO) <= 0) {
            return null;
        }
        return n;
    }

    /** Town per-trip driver fee when subscription billing is on; zero in accept top-up (pack) mode. */
    @Transactional(readOnly = true)
    public BigDecimal resolveDriverHirePerTripFee(UUID townId) {
        if (!resolveDriverHireSubscriptionModeEnabled(townId)) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        TownOperationalConfigResponse cfg = getOperationalConfig(townId);
        return resolveDriverHirePerTripFee(cfg);
    }

    private BigDecimal resolveDriverHirePerTripFee(TownOperationalConfigResponse cfg) {
        BigDecimal townFee = cfg.getDriverHireDriverBookingFee() == null
                ? BigDecimal.ZERO
                : cfg.getDriverHireDriverBookingFee();
        if (townFee.compareTo(BigDecimal.ZERO) > 0) {
            return townFee.setScale(2, RoundingMode.HALF_UP);
        }
        var platform = platformDriverHireSettingsService.get();
        if (platform != null
                && platform.getPerRidePlatformFee() != null
                && platform.getPerRidePlatformFee().compareTo(BigDecimal.ZERO) > 0) {
            return platform.getPerRidePlatformFee().setScale(2, RoundingMode.HALF_UP);
        }
        return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
    }

    public TownShopSettingsResponse toShopSettings(UUID townId) {
        if (!townRepository.existsById(townId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Town not found");
        }
        TownOperationalConfigResponse cfg = getOperationalConfig(townId);
        DriverHireSubscriptionPricing driverSub = resolveDriverHireSubscriptionPricing(townId);
        DriverHireSearchRadius searchRadius = resolveDriverHireSearchRadius(townId);
        DriverHireDutyPolicy dutyPolicy = resolveDriverHireDutyPolicy(townId);
        DriverHireRoutePolicy routePolicy = resolveDriverHireRoutePolicy(townId);
        TownOperationalConfigResponse.ScratchServiceRuleResponse beautyScratch = cfg.getScratchByService() == null
                ? null
                : cfg.getScratchByService().get("BEAUTY");
        boolean vendorAgentDeliveryEnabled = townVendorAgentDeliveryConfigService.get(townId).isEnabled();
        HomeServicesResolved homeServices = resolveHomeServicesSettings(cfg);
        return TownShopSettingsResponse.builder()
                .themeColor(cfg.getThemeColor())
                .bestDealsEnabled(cfg.isBestDealsEnabled())
                .dealPrices(cfg.getDealPrices())
                .platformFee(cfg.getPlatformFee())
                .codEnabled(cfg.isCodEnabled())
                .upiEnabled(cfg.isUpiEnabled())
                .codCharge(cfg.getCodCharge())
                .deliveryWindowStart(cfg.getDeliveryWindowStart())
                .deliveryWindowEnd(cfg.getDeliveryWindowEnd())
                .laundryEnabled(cfg.isLaundryEnabled())
                .beautyEnabled(cfg.isBeautyEnabled())
                .diagnosticsEnabled(cfg.isDiagnosticsEnabled())
                .foodDeliveryEnabled(cfg.isFoodDeliveryEnabled())
                .driverHireEnabled(cfg.isDriverHireEnabled())
                .driverHireBookingFee(cfg.getDriverHireBookingFee())
                .driverHireDriverBookingFee(cfg.getDriverHireDriverBookingFee())
                .driverHireDriverPerTripFee(resolveDriverHirePerTripFee(townId))
                .driverHireMonthlySubscriptionAmount(driverSub.monthly())
                .driverHireYearlySubscriptionAmount(driverSub.yearly())
                .driverHireSubscriptionModeEnabled(resolveDriverHireSubscriptionModeEnabled(townId))
                .driverHireAcceptRechargePlans(resolveDriverHireAcceptRechargePlans(townId))
                .driverHireSearchRingKm(searchRadius.ringKm())
                .driverHireSearchMaxRadiusKm(searchRadius.maxRadiusKm())
                .driverHireSecurityDepositAmount(dutyPolicy.securityDepositAmount())
                .driverHireNoShowPenaltyAmount(dutyPolicy.noShowPenaltyAmount())
                .driverHireNoShowGraceMinutes(dutyPolicy.noShowGraceMinutes())
                .driverHireDutyReminderMinutesBefore(dutyPolicy.dutyReminderMinutesBefore())
                .driverHireRouteAvgSpeedKmh(routePolicy.routeAvgSpeedKmh())
                .driverHireRouteFeasibilityBufferHours(routePolicy.routeFeasibilityBufferHours())
                .groceryEnabled(cfg.isGroceryEnabled())
                .vendorAgentDeliveryEnabled(vendorAgentDeliveryEnabled)
                .diagnosticsPlatformFeeFlat(cfg.getDiagnosticsPlatformFeeFlat())
                .diagnosticsCodEnabled(cfg.isDiagnosticsCodEnabled())
                .diagnosticsCodSurchargeAmount(cfg.getDiagnosticsCodSurchargeAmount())
                .homeServicesEnabled(homeServices.enabled())
                .homeServicesCodEnabled(homeServices.codEnabled())
                .homeServicesUpiEnabled(homeServices.upiEnabled())
                .homeServicesPlatformFeeFlat(homeServices.platformFeeFlat())
                .homeServicesBookingFeeFlat(homeServices.bookingFeeFlat())
                .homeServicesCodSurchargeAmount(homeServices.codSurchargeAmount())
                .servicesFreeCancelBeforeTravel(homeServices.freeCancelBeforeTravel())
                .homeServicesLabourCommissionPercent(homeServices.labourCommissionPercent())
                .instaAssistBuyerCommissionPercent(homeServices.instaAssistBuyerCommissionPercent())
                .instaAssistLabourCommissionPercent(homeServices.instaAssistLabourCommissionPercent())
                .hubTechnicianApprovalEnabled(homeServices.hubTechnicianApprovalEnabled())
                .hubTechnicianRosterEnabled(resolveHubTechnicianRosterEnabled(cfg))
                .inviteRingMinutes(homeServices.inviteRingMinutes())
                .beautyMinPrepayAmount(cfg.getBeautyMinPrepayAmount())
                .beautyParlourPaymentFee(cfg.getBeautyParlourPaymentFee())
                .beautyScratchEnabled(beautyScratch != null && beautyScratch.isEnabled())
                .beautyScratchPrepayFilter(beautyScratch == null || beautyScratch.getPrepayModeFilter() == null
                        ? "BOTH"
                        : beautyScratch.getPrepayModeFilter())
                .beautyScratchRewardMax(beautyScratch == null || beautyScratch.getRewardMax() == null
                        ? BigDecimal.ZERO
                        : beautyScratch.getRewardMax())
                .beautyScratchRewardMin(beautyScratch == null || beautyScratch.getRewardMin() == null
                        ? BigDecimal.ZERO
                        : beautyScratch.getRewardMin())
                .beautyScratchMinOrderAmount(beautyScratch == null || beautyScratch.getMinOrderAmount() == null
                        ? BigDecimal.ZERO
                        : beautyScratch.getMinOrderAmount())
                .beautyScratchPartialEnabled(beautyScratch != null && beautyScratch.isPartialPrepayEnabled())
                .beautyScratchPartialRewardMax(beautyScratch == null || beautyScratch.getPartialRewardMax() == null
                        ? BigDecimal.ZERO
                        : beautyScratch.getPartialRewardMax())
                .beautyScratchPartialRewardMin(beautyScratch == null || beautyScratch.getPartialRewardMin() == null
                        ? BigDecimal.ZERO
                        : beautyScratch.getPartialRewardMin())
                .beautyScratchPartialMinPrepayAmount(
                        beautyScratch == null || beautyScratch.getPartialMinPrepayAmount() == null
                                ? BigDecimal.ZERO
                                : beautyScratch.getPartialMinPrepayAmount())
                .beautyScratchRewardDisplayMax(beautyScratch == null
                        ? BigDecimal.ZERO
                        : ScratchServiceRules.effectiveDisplayMax(
                                beautyScratch.getRewardDisplayMax(), beautyScratch.getRewardMax()))
                .beautyScratchPartialRewardDisplayMax(beautyScratch == null || !beautyScratch.isPartialPrepayEnabled()
                        ? BigDecimal.ZERO
                        : ScratchServiceRules.effectiveDisplayMax(
                                beautyScratch.getPartialRewardDisplayMax(), beautyScratch.getPartialRewardMax()))
                .build();
    }

    private void applyBeautyPaymentSettings(Map<String, Object> value, UpdateTownConfigRequest request) {
        if (request.getBeautyMinPrepayAmount() != null) {
            value.put("beautyMinPrepayAmount", normalizeNonNegativeMoney(request.getBeautyMinPrepayAmount()));
        }
        if (request.getBeautyParlourPaymentFee() != null) {
            value.put("beautyParlourPaymentFee", normalizeNonNegativeMoney(request.getBeautyParlourPaymentFee()));
        }
    }

    private static BigDecimal normalizeNonNegativeMoney(BigDecimal raw) {
        if (raw == null || raw.compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Amount must be ₹0 or more");
        }
        return raw.setScale(2, RoundingMode.HALF_UP);
    }

    private BigDecimal readBeautyMinPrepayAmount(Map<String, Object> value) {
        return readMoney(value, "beautyMinPrepayAmount", BigDecimal.ZERO);
    }

    private BigDecimal readBeautyParlourPaymentFee(Map<String, Object> value) {
        return readMoney(value, "beautyParlourPaymentFee", BigDecimal.ZERO);
    }

    private void applyPaymentSettings(Map<String, Object> value, UpdateTownConfigRequest request) {
        boolean codEnabled = request.getCodEnabled() != null
                ? request.getCodEnabled()
                : readCodEnabled(value);
        boolean upiEnabled = request.getUpiEnabled() != null
                ? request.getUpiEnabled()
                : readUpiEnabled(value);
        BigDecimal codCharge = request.getCodCharge() != null
                ? normalizeCodCharge(request.getCodCharge())
                : readCodCharge(value);
        if (!codEnabled && !upiEnabled) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "Enable at least one payment method (COD or UPI)");
        }
        value.put("codEnabled", codEnabled);
        value.put("upiEnabled", upiEnabled);
        value.put("codCharge", codCharge);
    }

    static BigDecimal normalizeCodCharge(BigDecimal raw) {
        if (raw == null || raw.compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "COD charge must be ₹0 or more");
        }
        return raw.setScale(2, RoundingMode.HALF_UP);
    }

    private static boolean readLaundryEnabled(Map<String, Object> value) {
        if (value == null || value.get("laundryEnabled") == null) {
            return false;
        }
        return truthy(value.get("laundryEnabled"));
    }

    private static boolean readBeautyEnabled(Map<String, Object> value) {
        if (value == null || value.get("beautyEnabled") == null) {
            return false;
        }
        return truthy(value.get("beautyEnabled"));
    }

    private static boolean readDiagnosticsEnabled(Map<String, Object> value) {
        if (value == null || value.get("diagnosticsEnabled") == null) {
            return false;
        }
        return truthy(value.get("diagnosticsEnabled"));
    }

    private static boolean readFoodDeliveryEnabled(Map<String, Object> value) {
        if (value == null || value.get("foodDeliveryEnabled") == null) {
            return false;
        }
        return truthy(value.get("foodDeliveryEnabled"));
    }

    private static boolean readDriverHireEnabled(Map<String, Object> value) {
        if (value == null || value.get("driverHireEnabled") == null) {
            return false;
        }
        return truthy(value.get("driverHireEnabled"));
    }

    private BigDecimal readDriverHireBookingFee(Map<String, Object> value) {
        return normalizePlatformFee(readMoney(value, "driverHireBookingFee", BigDecimal.ZERO));
    }

    private BigDecimal readDriverHireDriverBookingFee(Map<String, Object> value) {
        return normalizePlatformFee(readMoney(value, "driverHireDriverBookingFee", BigDecimal.ZERO));
    }

    private BigDecimal readDriverHireMonthlySubscriptionAmount(Map<String, Object> value) {
        return normalizePlatformFee(readMoney(value, "driverHireMonthlySubscriptionAmount", BigDecimal.ZERO));
    }

    private BigDecimal readDriverHireYearlySubscriptionAmount(Map<String, Object> value) {
        return normalizePlatformFee(readMoney(value, "driverHireYearlySubscriptionAmount", BigDecimal.ZERO));
    }

    private static boolean readGroceryEnabled(Map<String, Object> value) {
        if (value == null || value.get("groceryEnabled") == null) {
            return true;
        }
        return truthy(value.get("groceryEnabled"));
    }

    private static boolean readDiagnosticsCodEnabled(Map<String, Object> value) {
        if (value == null || value.get("diagnosticsCodEnabled") == null) {
            return true;
        }
        return truthy(value.get("diagnosticsCodEnabled"));
    }

    private BigDecimal readDiagnosticsPlatformFeeFlat(Map<String, Object> value) {
        return normalizePlatformFee(readMoney(value, "diagnosticsPlatformFeeFlat", BigDecimal.ZERO));
    }

    private BigDecimal readDiagnosticsCodSurchargeAmount(Map<String, Object> value) {
        return normalizeCodCharge(readMoney(value, "diagnosticsCodSurchargeAmount", BigDecimal.ZERO));
    }

    private static UpdateTownConfigRequest toUpdateRequest(PatchTownFeatureFlagsRequest request) {
        UpdateTownConfigRequest mapped = new UpdateTownConfigRequest();
        mapped.setDiagnosticsEnabled(request.getDiagnosticsEnabled());
        mapped.setDiagnosticsPlatformFeeFlat(request.getDiagnosticsPlatformFeeFlat());
        mapped.setDiagnosticsCodEnabled(request.getDiagnosticsCodEnabled());
        mapped.setDiagnosticsCodSurchargeAmount(request.getDiagnosticsCodSurchargeAmount());
        mapped.setHomeServicesEnabled(request.getHomeServicesEnabled());
        mapped.setHomeServicesCodEnabled(request.getHomeServicesCodEnabled());
        mapped.setHomeServicesUpiEnabled(request.getHomeServicesUpiEnabled());
        mapped.setHomeServicesPlatformFeeFlat(request.getHomeServicesPlatformFeeFlat());
        mapped.setHomeServicesBookingFeeFlat(request.getHomeServicesBookingFeeFlat());
        mapped.setHomeServicesCodSurchargeAmount(request.getHomeServicesCodSurchargeAmount());
        mapped.setServicesFreeCancelBeforeTravel(request.getServicesFreeCancelBeforeTravel());
        mapped.setHomeServicesHubWalkInEnabled(request.getHomeServicesHubWalkInEnabled());
        mapped.setHomeServicesFemaleHelperEnabled(request.getHomeServicesFemaleHelperEnabled());
        mapped.setHubTechnicianRosterEnabled(request.getHubTechnicianRosterEnabled());
        mapped.setInstaAssistBuyerCommissionPercent(request.getInstaAssistBuyerCommissionPercent());
        mapped.setInstaAssistLabourCommissionPercent(request.getInstaAssistLabourCommissionPercent());
        return mapped;
    }

    private static void applyDiagnosticsSettings(Map<String, Object> value, UpdateTownConfigRequest request) {
        if (request.getDiagnosticsEnabled() != null) {
            value.put("diagnosticsEnabled", request.getDiagnosticsEnabled());
        }
        if (request.getDiagnosticsPlatformFeeFlat() != null) {
            value.put("diagnosticsPlatformFeeFlat", normalizePlatformFee(request.getDiagnosticsPlatformFeeFlat()));
        }
        if (request.getDiagnosticsCodEnabled() != null) {
            value.put("diagnosticsCodEnabled", request.getDiagnosticsCodEnabled());
        }
        if (request.getDiagnosticsCodSurchargeAmount() != null) {
            value.put(
                    "diagnosticsCodSurchargeAmount",
                    normalizeCodCharge(request.getDiagnosticsCodSurchargeAmount()));
        }
    }

    public record HomeServicesResolved(
            boolean enabled,
            boolean codEnabled,
            boolean upiEnabled,
            BigDecimal platformFeeFlat,
            BigDecimal bookingFeeFlat,
            BigDecimal codSurchargeAmount,
            boolean freeCancelBeforeTravel,
            boolean hubWalkInEnabled,
            boolean femaleHelperEnabled,
            BigDecimal labourCommissionPercent,
            BigDecimal instaAssistBuyerCommissionPercent,
            BigDecimal instaAssistLabourCommissionPercent,
            boolean hubTechnicianApprovalEnabled,
            int inviteRingMinutes) {}

    @Transactional(readOnly = true)
    public HomeServicesResolved resolveHomeServicesSettings(UUID townId) {
        return resolveHomeServicesSettings(getOperationalConfig(townId));
    }

    public HomeServicesResolved resolveHomeServicesSettings(TownOperationalConfigResponse cfg) {
        PlatformHomeServicesSettings platform = platformHomeServicesSettingsService.get();
        boolean enabled = cfg.getHomeServicesEnabled() != null
                ? cfg.getHomeServicesEnabled()
                : platform != null && platform.isHomeServicesMasterEnabled();
        boolean codEnabled = cfg.getHomeServicesCodEnabled() != null
                ? cfg.getHomeServicesCodEnabled()
                : platform == null || platform.isServicesCodEnabled();
        boolean upiEnabled = cfg.getHomeServicesUpiEnabled() != null
                ? cfg.getHomeServicesUpiEnabled()
                : platform == null || platform.isServicesUpiEnabled();
        BigDecimal platformFee = cfg.getHomeServicesPlatformFeeFlat() != null
                ? cfg.getHomeServicesPlatformFeeFlat()
                : platform != null && platform.getServicesPlatformFeeFlat() != null
                        ? platform.getServicesPlatformFeeFlat()
                        : BigDecimal.ZERO;
        BigDecimal bookingFee = cfg.getHomeServicesBookingFeeFlat() != null
                ? cfg.getHomeServicesBookingFeeFlat()
                : platform != null && platform.getServicesBookingFeeFlat() != null
                        ? platform.getServicesBookingFeeFlat()
                        : BigDecimal.ZERO;
        BigDecimal codSurcharge = cfg.getHomeServicesCodSurchargeAmount() != null
                ? cfg.getHomeServicesCodSurchargeAmount()
                : platform != null && platform.getServicesCodSurchargeAmount() != null
                        ? platform.getServicesCodSurchargeAmount()
                        : BigDecimal.ZERO;
        boolean freeCancel = cfg.getServicesFreeCancelBeforeTravel() != null
                ? cfg.getServicesFreeCancelBeforeTravel()
                : platform == null || platform.isServicesFreeCancelBeforeTravel();
        boolean hubWalkIn = cfg.getHomeServicesHubWalkInEnabled() != null
                ? cfg.getHomeServicesHubWalkInEnabled()
                : platform == null || platform.isHubWalkInEnabled();
        boolean femaleHelper = cfg.getHomeServicesFemaleHelperEnabled() != null
                ? cfg.getHomeServicesFemaleHelperEnabled()
                : platform == null || platform.isFemaleHelperEnabled();
        BigDecimal labourCommission = cfg.getHomeServicesLabourCommissionPercent() != null
                ? cfg.getHomeServicesLabourCommissionPercent()
                : platform != null && platform.getLabourCommissionPercent() != null
                        ? platform.getLabourCommissionPercent()
                        : new BigDecimal("15.00");
        BigDecimal instaBuyer = cfg.getInstaAssistBuyerCommissionPercent() != null
                ? cfg.getInstaAssistBuyerCommissionPercent()
                : platform != null && platform.getInstaAssistBuyerCommissionPercent() != null
                        ? platform.getInstaAssistBuyerCommissionPercent()
                        : BigDecimal.ZERO;
        BigDecimal instaHelper = cfg.getInstaAssistLabourCommissionPercent() != null
                ? cfg.getInstaAssistLabourCommissionPercent()
                : platform != null && platform.getInstaAssistLabourCommissionPercent() != null
                        ? platform.getInstaAssistLabourCommissionPercent()
                        : new BigDecimal("15.00");
        boolean hubApprove = platform != null && platform.isHubTechnicianApprovalEnabled();
        int ringMinutes = platform != null ? Math.max(1, platform.getInviteRingMinutes()) : 2;
        return new HomeServicesResolved(
                enabled,
                codEnabled,
                upiEnabled,
                platformFee.setScale(2, RoundingMode.HALF_UP),
                bookingFee.setScale(2, RoundingMode.HALF_UP),
                codSurcharge.setScale(2, RoundingMode.HALF_UP),
                freeCancel,
                hubWalkIn,
                femaleHelper,
                labourCommission.setScale(2, RoundingMode.HALF_UP),
                instaBuyer.setScale(2, RoundingMode.HALF_UP),
                instaHelper.setScale(2, RoundingMode.HALF_UP),
                hubApprove,
                ringMinutes);
    }

    private static boolean resolveHubTechnicianRosterEnabled(TownOperationalConfigResponse cfg) {
        return cfg.getHubTechnicianRosterEnabled() != null && cfg.getHubTechnicianRosterEnabled();
    }

    private static Boolean readNullableBoolean(Map<String, Object> value, String key) {
        if (value == null || !value.containsKey(key)) {
            return null;
        }
        Object raw = value.get(key);
        if (raw == null) {
            return null;
        }
        return truthy(raw);
    }

    private BigDecimal readNullablePlatformFee(Map<String, Object> value, String key) {
        if (value == null || !value.containsKey(key) || value.get(key) == null) {
            return null;
        }
        return normalizePlatformFee(readMoney(value, key, BigDecimal.ZERO));
    }

    private BigDecimal readNullableCodCharge(Map<String, Object> value, String key) {
        if (value == null || !value.containsKey(key) || value.get(key) == null) {
            return null;
        }
        return normalizeCodCharge(readMoney(value, key, BigDecimal.ZERO));
    }

    private BigDecimal readNullablePercent(Map<String, Object> value, String key) {
        if (value == null || !value.containsKey(key) || value.get(key) == null) {
            return null;
        }
        return PlatformHomeServicesSettingsService.percent(readMoney(value, key, BigDecimal.ZERO));
    }

    private static void applyHomeServicesSettings(Map<String, Object> value, UpdateTownConfigRequest request) {
        if (request.getHomeServicesEnabled() != null) {
            value.put("homeServicesEnabled", request.getHomeServicesEnabled());
        }
        if (request.getHomeServicesCodEnabled() != null) {
            value.put("homeServicesCodEnabled", request.getHomeServicesCodEnabled());
        }
        if (request.getHomeServicesUpiEnabled() != null) {
            value.put("homeServicesUpiEnabled", request.getHomeServicesUpiEnabled());
        }
        if (request.getHomeServicesPlatformFeeFlat() != null) {
            value.put(
                    "homeServicesPlatformFeeFlat",
                    normalizePlatformFee(request.getHomeServicesPlatformFeeFlat()));
        }
        if (request.getHomeServicesBookingFeeFlat() != null) {
            value.put(
                    "homeServicesBookingFeeFlat",
                    normalizePlatformFee(request.getHomeServicesBookingFeeFlat()));
        }
        if (request.getHomeServicesLabourCommissionPercent() != null) {
            value.put(
                    "homeServicesLabourCommissionPercent",
                    PlatformHomeServicesSettingsService.percent(request.getHomeServicesLabourCommissionPercent()));
        }
        if (request.getHomeServicesCodSurchargeAmount() != null) {
            value.put(
                    "homeServicesCodSurchargeAmount",
                    normalizeCodCharge(request.getHomeServicesCodSurchargeAmount()));
        }
        if (request.getServicesFreeCancelBeforeTravel() != null) {
            value.put("servicesFreeCancelBeforeTravel", request.getServicesFreeCancelBeforeTravel());
        }
        if (request.getHomeServicesHubWalkInEnabled() != null) {
            value.put("homeServicesHubWalkInEnabled", request.getHomeServicesHubWalkInEnabled());
        }
        if (request.getHomeServicesFemaleHelperEnabled() != null) {
            value.put("homeServicesFemaleHelperEnabled", request.getHomeServicesFemaleHelperEnabled());
        }
        if (request.getHubTechnicianRosterEnabled() != null) {
            value.put("hubTechnicianRosterEnabled", request.getHubTechnicianRosterEnabled());
        }
        if (request.getInstaAssistBuyerCommissionPercent() != null) {
            value.put(
                    "instaAssistBuyerCommissionPercent",
                    PlatformHomeServicesSettingsService.percent(request.getInstaAssistBuyerCommissionPercent()));
        }
        if (request.getInstaAssistLabourCommissionPercent() != null) {
            value.put(
                    "instaAssistLabourCommissionPercent",
                    PlatformHomeServicesSettingsService.percent(request.getInstaAssistLabourCommissionPercent()));
        }
    }

    private static boolean readCodEnabled(Map<String, Object> value) {
        if (value == null || value.get("codEnabled") == null) {
            return true;
        }
        return truthy(value.get("codEnabled"));
    }

    private static boolean readUpiEnabled(Map<String, Object> value) {
        if (value == null || value.get("upiEnabled") == null) {
            return true;
        }
        return truthy(value.get("upiEnabled"));
    }

    private BigDecimal readCodCharge(Map<String, Object> value) {
        if (value == null) {
            return BigDecimal.ZERO;
        }
        BigDecimal n = asDecimal(value.get("codCharge"));
        if (n == null || n.compareTo(BigDecimal.ZERO) < 0) {
            return BigDecimal.ZERO;
        }
        return n.setScale(2, RoundingMode.HALF_UP);
    }

    private static String readThemeColor(Map<String, Object> value) {
        if (value == null || value.get("themeColor") == null) {
            return DEFAULT_THEME_COLOR;
        }
        try {
            return normalizeThemeColor(String.valueOf(value.get("themeColor")));
        } catch (BusinessException ignored) {
            return DEFAULT_THEME_COLOR;
        }
    }

    private static boolean readBestDealsEnabled(Map<String, Object> value) {
        if (value == null || value.get("bestDealsEnabled") == null) {
            return true;
        }
        Object raw = value.get("bestDealsEnabled");
        if (raw instanceof Boolean b) {
            return b;
        }
        return !"false".equalsIgnoreCase(String.valueOf(raw).trim());
    }

    private static List<Integer> defaultDealPrices() {
        return List.of(19, 29, 49, 99);
    }

    private static List<Integer> readDealPrices(Map<String, Object> value) {
        if (value == null || !(value.get("dealPrices") instanceof List<?> raw)) {
            return defaultDealPrices();
        }
        try {
            return normalizeDealPrices(raw);
        } catch (BusinessException ignored) {
            return defaultDealPrices();
        }
    }

    static List<Integer> normalizeDealPrices(List<?> raw) {
        if (raw == null || raw.size() != 4) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Enter exactly 4 deal prices");
        }
        List<Integer> out = new ArrayList<>(4);
        for (Object item : raw) {
            Integer n = asWholeRupees(item);
            if (n == null || n < 1) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Each deal price must be a whole number ≥ 1");
            }
            out.add(n);
        }
        return List.copyOf(out);
    }

    private BigDecimal readPlatformFee(Map<String, Object> value) {
        if (value == null) {
            return BigDecimal.ZERO;
        }
        BigDecimal n = asDecimal(value.get("platformFee"));
        if (n == null || n.compareTo(BigDecimal.ZERO) < 0) {
            return BigDecimal.ZERO;
        }
        return n.setScale(2, RoundingMode.HALF_UP);
    }

    static BigDecimal normalizePlatformFee(BigDecimal raw) {
        if (raw == null || raw.compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Platform fee must be ₹0 or more");
        }
        return raw.setScale(2, RoundingMode.HALF_UP);
    }

    private void applyScratchCard(Map<String, Object> value, UpdateTownConfigRequest request) {
        Map<String, ScratchServiceRules.Rule> rules = ScratchServiceRules.read(value);
        if (request.getScratchByService() != null && !request.getScratchByService().isEmpty()) {
            for (Map.Entry<String, Map<String, Object>> entry : request.getScratchByService().entrySet()) {
                ScratchServiceKind kind = ScratchServiceKind.parse(entry.getKey());
                String key = kind.name();
                Map<String, Object> patch = entry.getValue();
                if (patch == null || patch.isEmpty()) {
                    continue;
                }
                ScratchServiceRules.Rule base = rules.get(key);
                if (base == null) {
                    base = rules.get(ScratchServiceKind.GROCERY.name());
                }
                ScratchServiceRules.Rule merged = ScratchServiceRules.Rule.builder()
                        .enabled(patchBool(patch, "enabled", base.enabled()))
                        .rewardMin(patchMoney(patch, "rewardMin", base.rewardMin()))
                        .rewardMax(patchMoney(patch, "rewardMax", base.rewardMax()))
                        .minOrderAmount(patchMoney(patch, "minOrderAmount", base.minOrderAmount()))
                        .prepayModeFilter(patch.containsKey("prepayModeFilter") && patch.get("prepayModeFilter") != null
                                ? ScratchPrepayModeFilter.parse(String.valueOf(patch.get("prepayModeFilter")))
                                : base.prepayModeFilter())
                        .issueAfterRating(patchBool(patch, "issueAfterRating", base.issueAfterRating()))
                        .partialPrepayEnabled(resolvePartialPrepayEnabled(patch, base))
                        .partialRewardMin(patchMoney(patch, "partialRewardMin", base.partialRewardMin()))
                        .partialRewardMax(patchMoney(patch, "partialRewardMax", base.partialRewardMax()))
                        .partialMinPrepayAmount(patchMoney(patch, "partialMinPrepayAmount", base.partialMinPrepayAmount()))
                        .rewardDisplayMax(patchMoney(patch, "rewardDisplayMax", base.rewardDisplayMax()))
                        .partialRewardDisplayMax(
                                patchMoney(patch, "partialRewardDisplayMax", base.partialRewardDisplayMax()))
                        .build();
                if (kind == ScratchServiceKind.BEAUTY) {
                    merged = syncBeautyScratchPrepayFlags(merged);
                }
                rules.put(key, ScratchServiceRules.normalize(merged, scratchServiceLabel(kind)));
            }
        }
        boolean legacyTouch = request.getScratchCardEnabled() != null
                || request.getScratchRewardMin() != null
                || request.getScratchRewardMax() != null
                || request.getScratchMinGoodsAmount() != null;
        if (legacyTouch) {
            ScratchServiceRules.Rule grocery = rules.get(ScratchServiceKind.GROCERY.name());
            boolean enabled = request.getScratchCardEnabled() != null
                    ? request.getScratchCardEnabled()
                    : grocery.enabled();
            BigDecimal min = request.getScratchRewardMin() != null
                    ? normalizeScratchMoney(request.getScratchRewardMin(), "Reward min")
                    : grocery.rewardMin();
            BigDecimal max = request.getScratchRewardMax() != null
                    ? normalizeScratchMoney(request.getScratchRewardMax(), "Reward max")
                    : grocery.rewardMax();
            BigDecimal threshold = request.getScratchMinGoodsAmount() != null
                    ? normalizeScratchMoney(request.getScratchMinGoodsAmount(), "Min goods amount")
                    : grocery.minOrderAmount();
            ScratchServiceRules.Rule merged = ScratchServiceRules.Rule.builder()
                    .enabled(enabled)
                    .rewardMin(min)
                    .rewardMax(max)
                    .minOrderAmount(threshold)
                    .prepayModeFilter(grocery.prepayModeFilter())
                    .issueAfterRating(grocery.issueAfterRating())
                    .partialPrepayEnabled(grocery.partialPrepayEnabled())
                    .partialRewardMin(grocery.partialRewardMin())
                    .partialRewardMax(grocery.partialRewardMax())
                    .partialMinPrepayAmount(grocery.partialMinPrepayAmount())
                    .rewardDisplayMax(grocery.rewardDisplayMax())
                    .partialRewardDisplayMax(grocery.partialRewardDisplayMax())
                    .build();
            rules.put(
                    ScratchServiceKind.GROCERY.name(),
                    ScratchServiceRules.normalize(merged, scratchServiceLabel(ScratchServiceKind.GROCERY)));
        }
        ScratchServiceRules.write(value, rules);
    }

    private static String scratchServiceLabel(ScratchServiceKind kind) {
        return switch (kind) {
            case GROCERY -> "Grocery scratch";
            case LAUNDRY -> "Laundry scratch";
            case BEAUTY -> "Glam scratch";
        };
    }

    private static boolean resolvePartialPrepayEnabled(Map<String, Object> patch, ScratchServiceRules.Rule base) {
        if (patch.containsKey("partialPrepayEnabled") && patch.get("partialPrepayEnabled") != null) {
            return ScratchServiceRules.readBoolValue(patch.get("partialPrepayEnabled"), false);
        }
        if (patch.containsKey("prepayModeFilter") && patch.get("prepayModeFilter") != null) {
            ScratchPrepayModeFilter filter =
                    ScratchPrepayModeFilter.parse(String.valueOf(patch.get("prepayModeFilter")));
            if (filter == ScratchPrepayModeFilter.PARTIAL || filter == ScratchPrepayModeFilter.BOTH) {
                return true;
            }
            if (filter == ScratchPrepayModeFilter.FULL) {
                return false;
            }
        }
        return base.partialPrepayEnabled();
    }

    private static boolean patchBool(Map<String, Object> patch, String key, boolean fallback) {
        if (!patch.containsKey(key) || patch.get(key) == null) {
            return fallback;
        }
        return ScratchServiceRules.readBoolValue(patch.get(key), fallback);
    }

    private static BigDecimal patchMoney(Map<String, Object> patch, String key, BigDecimal fallback) {
        if (!patch.containsKey(key) || patch.get(key) == null) {
            return fallback;
        }
        Object raw = patch.get(key);
        if (raw instanceof Number n) {
            return BigDecimal.valueOf(n.doubleValue()).setScale(2, RoundingMode.HALF_UP);
        }
        if (raw instanceof String s && !s.isBlank()) {
            return new BigDecimal(s.trim()).setScale(2, RoundingMode.HALF_UP);
        }
        if (raw instanceof BigDecimal bd) {
            return bd.setScale(2, RoundingMode.HALF_UP);
        }
        return fallback;
    }

    /** Keep prepay filter and partial toggle aligned when admins save glam scratch rules. */
    private static ScratchServiceRules.Rule syncBeautyScratchPrepayFlags(ScratchServiceRules.Rule merged) {
        ScratchPrepayModeFilter filter = merged.prepayModeFilter() == null
                ? ScratchPrepayModeFilter.BOTH
                : merged.prepayModeFilter();
        boolean fullPay = ScratchServiceRules.fullPayScratchEnabled(filter);
        boolean partialPay = merged.partialPrepayEnabled() || filter == ScratchPrepayModeFilter.PARTIAL;
        ScratchPrepayModeFilter syncedFilter = ScratchServiceRules.derivePrepayFilter(fullPay, partialPay);
        return ScratchServiceRules.Rule.builder()
                .enabled(merged.enabled())
                .rewardMin(merged.rewardMin())
                .rewardMax(merged.rewardMax())
                .minOrderAmount(merged.minOrderAmount())
                .prepayModeFilter(syncedFilter)
                .issueAfterRating(merged.issueAfterRating())
                .partialPrepayEnabled(partialPay)
                .partialRewardMin(merged.partialRewardMin())
                .partialRewardMax(merged.partialRewardMax())
                .partialMinPrepayAmount(merged.partialMinPrepayAmount())
                .rewardDisplayMax(merged.rewardDisplayMax())
                .partialRewardDisplayMax(merged.partialRewardDisplayMax())
                .build();
    }

    private static boolean readBuyerMembershipEnabled(Map<String, Object> value) {
        if (value == null || value.get("buyerMembershipEnabled") == null) {
            return true;
        }
        Object raw = value.get("buyerMembershipEnabled");
        if (raw instanceof Boolean b) {
            return b;
        }
        return !"false".equalsIgnoreCase(String.valueOf(raw).trim());
    }

    private static int normalizeHeavyBagItemWarningThreshold(int raw) {
        if (raw < 1) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Heavy bag item warning must be at least 1");
        }
        return Math.min(raw, 99);
    }

    private static int readHeavyBagItemWarningThreshold(Map<String, Object> value) {
        if (value == null || value.get("hubHeavyBagItemWarningThreshold") == null) {
            return 8;
        }
        Object raw = value.get("hubHeavyBagItemWarningThreshold");
        if (raw instanceof Number number) {
            int n = number.intValue();
            return n >= 1 ? Math.min(n, 99) : 8;
        }
        try {
            int n = Integer.parseInt(String.valueOf(raw).trim());
            return n >= 1 ? Math.min(n, 99) : 8;
        } catch (NumberFormatException ex) {
            return 8;
        }
    }

    private static boolean readBuyerCancelOrderEnabled(Map<String, Object> value) {
        if (value == null || value.get("buyerCancelOrderEnabled") == null) {
            return true;
        }
        return truthy(value.get("buyerCancelOrderEnabled"));
    }

    private static boolean readBuyerCancelItemsEnabled(Map<String, Object> value) {
        if (value == null || value.get("buyerCancelItemsEnabled") == null) {
            return true;
        }
        return truthy(value.get("buyerCancelItemsEnabled"));
    }

    private static boolean readScratchCardEnabled(Map<String, Object> value) {
        if (value == null || value.get("scratchCardEnabled") == null) {
            return false;
        }
        Object raw = value.get("scratchCardEnabled");
        if (raw instanceof Boolean b) {
            return b;
        }
        return "true".equalsIgnoreCase(String.valueOf(raw).trim());
    }

    private BigDecimal readMoney(Map<String, Object> value, String key, BigDecimal fallback) {
        if (value == null) {
            return fallback;
        }
        BigDecimal n = asDecimal(value.get(key));
        if (n == null || n.compareTo(BigDecimal.ZERO) < 0) {
            return fallback;
        }
        return n.setScale(2, RoundingMode.HALF_UP);
    }

    static BigDecimal normalizeScratchMoney(BigDecimal raw, String label) {
        if (raw == null || raw.compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, label + " must be ₹0 or more");
        }
        return raw.setScale(2, RoundingMode.HALF_UP);
    }

    private static Integer asWholeRupees(Object raw) {
        if (raw == null) return null;
        if (raw instanceof Number n) {
            return n.intValue();
        }
        if (raw instanceof String s && !s.isBlank()) {
            try {
                return Integer.parseInt(s.trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    static String normalizeThemeColor(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "themeColor is required");
        }
        String hex = raw.trim();
        if (!hex.startsWith("#")) {
            hex = "#" + hex;
        }
        hex = hex.toUpperCase();
        if (!hex.matches("^#[0-9A-F]{6}$")) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "themeColor must be a hex color like #009111");
        }
        return hex;
    }

    private BigDecimal asDecimal(Object raw) {
        if (raw == null) return null;
        if (raw instanceof Number n) {
            return BigDecimal.valueOf(n.doubleValue()).setScale(2, RoundingMode.HALF_UP);
        }
        if (raw instanceof String s && !s.isBlank()) {
            return new BigDecimal(s.trim()).setScale(2, RoundingMode.HALF_UP);
        }
        return null;
    }

    static List<String> settingsChangeParts(Map<String, Object> before, Map<String, Object> after) {
        Map<String, Object> left = before != null ? before : Map.of();
        Map<String, Object> right = after != null ? after : Map.of();
        List<String> parts = new ArrayList<>();
        addMoneyChange(parts, "Min order", left.get("minOrderValue"), right.get("minOrderValue"));
        addMoneyChange(parts, "Platform fee", left.get("platformFee"), right.get("platformFee"));
        addPlainChange(parts, "Delivery mode", left.get("deliveryMode"), right.get("deliveryMode"));
        addPlainChange(parts, "Delivery window start", left.get("deliveryWindowStart"), right.get("deliveryWindowStart"));
        addPlainChange(parts, "Delivery window end", left.get("deliveryWindowEnd"), right.get("deliveryWindowEnd"));
        addPlainChange(
                parts,
                "Hub heavy bag items",
                left.get("hubHeavyBagItemWarningThreshold"),
                right.get("hubHeavyBagItemWarningThreshold"));
        addPlainChange(parts, "Theme color", left.get("themeColor"), right.get("themeColor"));
        addBoolChange(parts, "Best deals", left.get("bestDealsEnabled"), right.get("bestDealsEnabled"));
        addBoolChange(parts, "Buyer membership", left.get("buyerMembershipEnabled"), right.get("buyerMembershipEnabled"));
        addBoolChange(parts, "Scratch card", left.get("scratchCardEnabled"), right.get("scratchCardEnabled"));
        if (!Objects.equals(stringify(left.get(ScratchServiceRules.MAP_KEY)), stringify(right.get(ScratchServiceRules.MAP_KEY)))) {
            parts.add("Scratch by service updated");
        }
        addBoolChange(parts, "Laundry", left.get("laundryEnabled"), right.get("laundryEnabled"));
        addBoolChange(parts, "Beauty", left.get("beautyEnabled"), right.get("beautyEnabled"));
        addBoolChange(parts, "Diagnostics", left.get("diagnosticsEnabled"), right.get("diagnosticsEnabled"));
        addBoolChange(parts, "Home services", left.get("homeServicesEnabled"), right.get("homeServicesEnabled"));
        addBoolChange(parts, "Home services COD", left.get("homeServicesCodEnabled"), right.get("homeServicesCodEnabled"));
        addBoolChange(parts, "Home services UPI", left.get("homeServicesUpiEnabled"), right.get("homeServicesUpiEnabled"));
        addMoneyChange(
                parts,
                "Home services platform fee",
                left.get("homeServicesPlatformFeeFlat"),
                right.get("homeServicesPlatformFeeFlat"));
        addMoneyChange(
                parts,
                "Home services booking fee",
                left.get("homeServicesBookingFeeFlat"),
                right.get("homeServicesBookingFeeFlat"));
        addPlainChange(
                parts,
                "Home services labour commission %",
                left.get("homeServicesLabourCommissionPercent"),
                right.get("homeServicesLabourCommissionPercent"));
        addMoneyChange(
                parts,
                "Home services COD surcharge",
                left.get("homeServicesCodSurchargeAmount"),
                right.get("homeServicesCodSurchargeAmount"));
        addPlainChange(
                parts,
                "InstaAssist booker commission % (legacy)",
                left.get("instaAssistBuyerCommissionPercent"),
                right.get("instaAssistBuyerCommissionPercent"));
        addPlainChange(
                parts,
                "InstaAssist helper commission %",
                left.get("instaAssistLabourCommissionPercent"),
                right.get("instaAssistLabourCommissionPercent"));
        addBoolChange(
                parts,
                "Home services free cancel",
                left.get("servicesFreeCancelBeforeTravel"),
                right.get("servicesFreeCancelBeforeTravel"));
        addBoolChange(parts, "Food delivery", left.get("foodDeliveryEnabled"), right.get("foodDeliveryEnabled"));
        addBoolChange(parts, "Grocery", left.get("groceryEnabled"), right.get("groceryEnabled"));
        addBoolChange(parts, "Buyer cancel order", left.get("buyerCancelOrderEnabled"), right.get("buyerCancelOrderEnabled"));
        addBoolChange(parts, "Buyer cancel items", left.get("buyerCancelItemsEnabled"), right.get("buyerCancelItemsEnabled"));
        addBoolChange(parts, "COD", left.get("codEnabled"), right.get("codEnabled"));
        addBoolChange(parts, "UPI / online pay", left.get("upiEnabled"), right.get("upiEnabled"));
        addMoneyChange(parts, "COD charge", left.get("codCharge"), right.get("codCharge"));
        addMoneyChange(parts, "Driver hire booking fee", left.get("driverHireBookingFee"), right.get("driverHireBookingFee"));
        addMoneyChange(
                parts,
                "Driver trip booking fee",
                left.get("driverHireDriverBookingFee"),
                right.get("driverHireDriverBookingFee"));
        addMoneyChange(
                parts,
                "Driver monthly sub",
                left.get("driverHireMonthlySubscriptionAmount"),
                right.get("driverHireMonthlySubscriptionAmount"));
        addMoneyChange(
                parts,
                "Driver yearly sub",
                left.get("driverHireYearlySubscriptionAmount"),
                right.get("driverHireYearlySubscriptionAmount"));
        if (!Objects.equals(stringify(left.get("dealPrices")), stringify(right.get("dealPrices")))) {
            parts.add("Deal prices: " + summarizeDealPrices(left.get("dealPrices"))
                    + " → " + summarizeDealPrices(right.get("dealPrices")));
        }
        if (!Objects.equals(stringify(left.get("deliverySlabs")), stringify(right.get("deliverySlabs")))) {
            parts.add("Delivery slabs: " + summarizeDeliverySlabs(left.get("deliverySlabs"))
                    + " → " + summarizeDeliverySlabs(right.get("deliverySlabs")));
        }
        return parts;
    }

    static String settingsChangeSummary(String townName, Map<String, Object> before, Map<String, Object> after) {
        List<String> parts = settingsChangeParts(before, after);
        String body = parts.isEmpty() ? "Updated settings" : String.join("; ", parts);
        String prefix = townName == null || townName.isBlank() ? "" : townName.trim() + " · ";
        String summary = prefix + body;
        return summary.length() <= 500 ? summary : summary.substring(0, 500);
    }

    private static void addMoneyChange(List<String> parts, String label, Object before, Object after) {
        String left = moneyLabel(before);
        String right = moneyLabel(after);
        if (!Objects.equals(left, right)) {
            parts.add(label + " " + left + " → " + right);
        }
    }

    private static void addPlainChange(List<String> parts, String label, Object before, Object after) {
        String left = stringify(before);
        String right = stringify(after);
        if (!Objects.equals(left, right)) {
            parts.add(label + " " + left + " → " + right);
        }
    }

    private static void addBoolChange(List<String> parts, String label, Object before, Object after) {
        if (Objects.equals(normalizeBool(before), normalizeBool(after))) {
            return;
        }
        parts.add(label + " " + boolLabel(before) + " → " + boolLabel(after));
    }

    private static Boolean normalizeBool(Object raw) {
        if (raw == null) {
            return null;
        }
        return truthy(raw);
    }

    private static String boolLabel(Object raw) {
        if (raw == null) {
            return "not set";
        }
        return truthy(raw) ? "on" : "off";
    }

    private static String summarizeDealPrices(Object raw) {
        if (!(raw instanceof List<?> list) || list.isEmpty()) {
            return "not set";
        }
        List<String> prices = new ArrayList<>();
        for (Object item : list) {
            Integer n = asWholeRupees(item);
            if (n != null) {
                prices.add("₹" + n);
            }
        }
        return prices.isEmpty() ? "not set" : String.join(", ", prices);
    }

    private static String summarizeDeliverySlabs(Object raw) {
        if (!(raw instanceof List<?> list) || list.isEmpty()) {
            return "none";
        }
        List<String> parts = new ArrayList<>();
        for (Object item : list) {
            if (!(item instanceof Map<?, ?> map)) {
                continue;
            }
            String min = moneyLabel(map.get("minOrderValue"));
            Object maxRaw = map.get("maxOrderValue");
            String max = maxRaw == null ? "∞" : moneyLabel(maxRaw);
            String fee = moneyLabel(map.get("deliveryFee"));
            parts.add(min + "–" + max + " @ " + fee);
        }
        return parts.isEmpty() ? "none" : String.join("; ", parts);
    }

    private static boolean truthy(Object raw) {
        if (raw instanceof Boolean b) {
            return b;
        }
        return "true".equalsIgnoreCase(stringify(raw));
    }

    private static String moneyLabel(Object raw) {
        if (raw == null) {
            return "—";
        }
        try {
            BigDecimal n = raw instanceof Number num
                    ? BigDecimal.valueOf(num.doubleValue())
                    : new BigDecimal(String.valueOf(raw));
            n = n.setScale(0, RoundingMode.HALF_UP);
            return "₹" + n.toPlainString();
        } catch (NumberFormatException ex) {
            return stringify(raw);
        }
    }

    private static String stringify(Object raw) {
        return raw == null ? "—" : String.valueOf(raw);
    }
}
