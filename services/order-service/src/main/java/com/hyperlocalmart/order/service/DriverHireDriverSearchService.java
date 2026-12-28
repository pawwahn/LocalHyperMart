package com.hyperlocalmart.order.service;

import com.hyperlocalmart.common.util.GeoDistance;
import com.hyperlocalmart.order.client.HireDriverClient;
import com.hyperlocalmart.order.client.HireDriverClient.HireDriverCard;
import com.hyperlocalmart.order.client.TownClient;
import com.hyperlocalmart.order.client.TownClient.DriverHireSearchRadius;
import com.hyperlocalmart.order.client.TownClient.TownDriverHireGeoRow;
import com.hyperlocalmart.order.client.TownClient.TownGeoPoint;
import com.hyperlocalmart.order.driverhire.DriverHireSearchContext;
import com.hyperlocalmart.order.dto.driverhire.DriverHireAvailableDriversResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class DriverHireDriverSearchService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final TownClient townClient;
    private final HireDriverClient hireDriverClient;

    public DriverHireAvailableDriversResponse findAvailable(
            UUID serviceTownId,
            Instant tripStartAt,
            Boolean haltingRequired,
            Double latitude,
            Double longitude,
            BigDecimal requestedRadiusKm) {
        if (!townClient.isDriverHireEnabled(serviceTownId)) {
            return emptyResponse(null, null, null);
        }
        DriverHireSearchRadius config = townClient.driverHireSearchRadius(serviceTownId);
        BigDecimal ringStep = config.ringKm();
        BigDecimal maxRadius = config.maxRadiusKm();
        BigDecimal radius = normalizeRadius(requestedRadiusKm, ringStep, maxRadius);

        DriverHireSearchContext anchorCtx = resolveAnchor(serviceTownId, latitude, longitude, radius, ringStep, maxRadius);
        if (anchorCtx == null) {
            return legacySingleTown(serviceTownId, tripStartAt, haltingRequired, ringStep, maxRadius);
        }

        Set<UUID> townIds = townsWithinRadius(serviceTownId, anchorCtx);
        LocalDate day = LocalDate.ofInstant(tripStartAt, IST);
        List<HireDriverCard> merged = new ArrayList<>();
        Map<UUID, TownDriverHireGeoRow> geoByTown = geoByTown();
        for (UUID townId : townIds) {
            List<HireDriverCard> chunk = hireDriverClient.bookable(townId, day);
            for (HireDriverCard card : chunk) {
                merged.add(enrich(card, geoByTown, anchorCtx, serviceTownId));
            }
        }
        merged = dedupePreferNearest(merged);
        if (hasGeoAnchor(anchorCtx)) {
            merged = filterWithinRadius(merged, radius);
        }
        if (Boolean.TRUE.equals(haltingRequired)) {
            merged = new ArrayList<>(merged.stream().filter(HireDriverCard::haltingAvailable).toList());
        }
        sortDrivers(merged, serviceTownId);

        boolean canExpand = radius.compareTo(maxRadius) < 0;
        return DriverHireAvailableDriversResponse.builder()
                .drivers(merged)
                .searchRadiusKm(radius)
                .ringStepKm(ringStep)
                .maxSearchRadiusKm(maxRadius)
                .canExpandSearch(canExpand)
                .anchorLatitude(anchorCtx.anchorLatitude())
                .anchorLongitude(anchorCtx.anchorLongitude())
                .build();
    }

    public DriverHireSearchContext resolveContextForBooking(
            UUID serviceTownId, Double latitude, Double longitude, BigDecimal requestedRadiusKm) {
        DriverHireSearchRadius config = townClient.driverHireSearchRadius(serviceTownId);
        BigDecimal radius = normalizeRadius(requestedRadiusKm, config.ringKm(), config.maxRadiusKm());
        DriverHireSearchContext ctx = resolveAnchor(serviceTownId, latitude, longitude, radius, config.ringKm(), config.maxRadiusKm());
        if (ctx != null) {
            return ctx;
        }
        TownGeoPoint point = townClient.townGeoPoint(serviceTownId);
        if (point != null && point.latitude() != null && point.longitude() != null) {
            return DriverHireSearchContext.builder()
                    .anchorLatitude(point.latitude().doubleValue())
                    .anchorLongitude(point.longitude().doubleValue())
                    .searchRadiusKm(radius)
                    .ringStepKm(config.ringKm())
                    .maxSearchRadiusKm(config.maxRadiusKm())
                    .build();
        }
        return DriverHireSearchContext.builder()
                .anchorLatitude(0)
                .anchorLongitude(0)
                .searchRadiusKm(radius)
                .ringStepKm(config.ringKm())
                .maxSearchRadiusKm(config.maxRadiusKm())
                .build();
    }

    public boolean hasGeoAnchor(DriverHireSearchContext ctx) {
        return ctx != null && (ctx.anchorLatitude() != 0 || ctx.anchorLongitude() != 0);
    }

    public Set<UUID> allowedDriverIds(UUID serviceTownId, Instant tripStartAt, DriverHireSearchContext ctx) {
        LocalDate day = LocalDate.ofInstant(tripStartAt, IST);
        Set<UUID> allowed = new LinkedHashSet<>();
        if (!hasGeoAnchor(ctx)) {
            hireDriverClient.bookable(serviceTownId, day).stream().map(HireDriverCard::userId).forEach(allowed::add);
            return allowed;
        }
        Map<UUID, TownDriverHireGeoRow> geoByTown = geoByTown();
        double maxKm = ctx.searchRadiusKm().doubleValue();
        Set<UUID> townIds = townsWithinRadius(serviceTownId, ctx);
        for (UUID townId : townIds) {
            for (HireDriverCard card : hireDriverClient.bookable(townId, day)) {
                HireDriverCard enriched = enrich(card, geoByTown, ctx, serviceTownId);
                if (withinRadiusKm(enriched, maxKm)) {
                    allowed.add(enriched.userId());
                }
            }
        }
        return allowed;
    }

    private DriverHireAvailableDriversResponse legacySingleTown(
            UUID serviceTownId,
            Instant tripStartAt,
            Boolean haltingRequired,
            BigDecimal ringStep,
            BigDecimal maxRadius) {
        LocalDate day = LocalDate.ofInstant(tripStartAt, IST);
        List<HireDriverCard> drivers = hireDriverClient.bookable(serviceTownId, day);
        if (Boolean.TRUE.equals(haltingRequired)) {
            drivers = drivers.stream().filter(HireDriverCard::haltingAvailable).toList();
        }
        BigDecimal radius = ringStep;
        return DriverHireAvailableDriversResponse.builder()
                .drivers(drivers)
                .searchRadiusKm(radius)
                .ringStepKm(ringStep)
                .maxSearchRadiusKm(maxRadius)
                .canExpandSearch(false)
                .build();
    }

    private Set<UUID> townsWithinRadius(UUID serviceTownId, DriverHireSearchContext ctx) {
        double maxKm = ctx.searchRadiusKm().doubleValue();
        LinkedHashSet<UUID> townIds = new LinkedHashSet<>();
        townIds.add(serviceTownId);
        for (TownDriverHireGeoRow row : townClient.driverHireGeoIndex()) {
            if (!row.driverHireEnabled() || row.latitude() == null || row.longitude() == null) {
                continue;
            }
            double d = GeoDistance.haversineKm(
                    ctx.anchorLatitude(),
                    ctx.anchorLongitude(),
                    row.latitude().doubleValue(),
                    row.longitude().doubleValue());
            if (d <= maxKm + 0.001) {
                townIds.add(row.townId());
            }
        }
        return townIds;
    }

    private DriverHireSearchContext resolveAnchor(
            UUID serviceTownId,
            Double latitude,
            Double longitude,
            BigDecimal radius,
            BigDecimal ringStep,
            BigDecimal maxRadius) {
        if (latitude != null && longitude != null) {
            return DriverHireSearchContext.builder()
                    .anchorLatitude(latitude)
                    .anchorLongitude(longitude)
                    .searchRadiusKm(radius)
                    .ringStepKm(ringStep)
                    .maxSearchRadiusKm(maxRadius)
                    .build();
        }
        TownGeoPoint point = townClient.townGeoPoint(serviceTownId);
        if (point == null || point.latitude() == null || point.longitude() == null) {
            return null;
        }
        return DriverHireSearchContext.builder()
                .anchorLatitude(point.latitude().doubleValue())
                .anchorLongitude(point.longitude().doubleValue())
                .searchRadiusKm(radius)
                .ringStepKm(ringStep)
                .maxSearchRadiusKm(maxRadius)
                .build();
    }

    private Map<UUID, TownDriverHireGeoRow> geoByTown() {
        Map<UUID, TownDriverHireGeoRow> map = new HashMap<>();
        for (TownDriverHireGeoRow row : townClient.driverHireGeoIndex()) {
            map.put(row.townId(), row);
        }
        return map;
    }

    private HireDriverCard enrich(
            HireDriverCard card,
            Map<UUID, TownDriverHireGeoRow> geoByTown,
            DriverHireSearchContext ctx,
            UUID serviceTownId) {
        UUID homeTownId = card.homeTownId() != null ? card.homeTownId() : serviceTownId;
        TownDriverHireGeoRow geo = geoByTown.get(homeTownId);
        String homeName = geo != null ? geo.displayName() : null;
        Double distanceKm = null;
        if (geo != null && geo.latitude() != null && geo.longitude() != null) {
            distanceKm = roundKm(GeoDistance.haversineKm(
                    ctx.anchorLatitude(),
                    ctx.anchorLongitude(),
                    geo.latitude().doubleValue(),
                    geo.longitude().doubleValue()));
        }
        return new HireDriverCard(
                card.userId(),
                card.displayName(),
                card.displayRating(),
                card.ratePerDay(),
                card.ratePerHour(),
                card.ratePer6Hours(),
                card.ratePer12Hours(),
                card.rateNightStayPerDay(),
                card.rateNightPerHour(),
                card.serviceCharge(),
                card.experienceYears(),
                card.experienceNotes(),
                card.online(),
                card.haltingAvailable(),
                card.phone(),
                card.aadhaarLast4(),
                card.drivingLicenseLast4(),
                homeTownId,
                homeName,
                distanceKm);
    }

    private static List<HireDriverCard> filterWithinRadius(List<HireDriverCard> drivers, BigDecimal radiusKm) {
        double maxKm = radiusKm.doubleValue();
        return drivers.stream().filter(card -> withinRadiusKm(card, maxKm)).collect(Collectors.toCollection(ArrayList::new));
    }

    private static boolean withinRadiusKm(HireDriverCard card, double maxKm) {
        if (card.distanceKm() == null) {
            return false;
        }
        return card.distanceKm() <= maxKm + 0.001;
    }

    private static List<HireDriverCard> dedupePreferNearest(List<HireDriverCard> merged) {
        Map<UUID, HireDriverCard> best = new LinkedHashMap<>();
        for (HireDriverCard card : merged) {
            HireDriverCard existing = best.get(card.userId());
            if (existing == null) {
                best.put(card.userId(), card);
                continue;
            }
            double dNew = card.distanceKm() != null ? card.distanceKm() : Double.MAX_VALUE;
            double dOld = existing.distanceKm() != null ? existing.distanceKm() : Double.MAX_VALUE;
            if (dNew < dOld) {
                best.put(card.userId(), card);
            }
        }
        return new ArrayList<>(best.values());
    }

    private static void sortDrivers(List<HireDriverCard> drivers, UUID serviceTownId) {
        drivers.sort(Comparator
                .comparing((HireDriverCard d) -> !serviceTownId.equals(d.homeTownId()))
                .thenComparing(d -> d.distanceKm() == null ? Double.MAX_VALUE : d.distanceKm())
                .thenComparing(HireDriverCard::displayName, String.CASE_INSENSITIVE_ORDER));
    }

    private static BigDecimal normalizeRadius(BigDecimal requested, BigDecimal ringStep, BigDecimal maxRadius) {
        BigDecimal radius = requested != null && requested.compareTo(BigDecimal.ZERO) > 0 ? requested : ringStep;
        if (radius.compareTo(maxRadius) > 0) {
            radius = maxRadius;
        }
        if (radius.compareTo(ringStep) < 0) {
            radius = ringStep;
        }
        return radius.setScale(2, RoundingMode.HALF_UP);
    }

    private static Double roundKm(double km) {
        return Math.round(km * 10.0) / 10.0;
    }

    private static DriverHireAvailableDriversResponse emptyResponse(BigDecimal ring, BigDecimal max, BigDecimal radius) {
        return DriverHireAvailableDriversResponse.builder()
                .drivers(List.of())
                .ringStepKm(ring)
                .maxSearchRadiusKm(max)
                .searchRadiusKm(radius)
                .canExpandSearch(false)
                .build();
    }
}