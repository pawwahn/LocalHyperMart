package com.hyperlocalmart.town.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hyperlocalmart.common.api.PageResponse;
import com.hyperlocalmart.town.client.UserClient;
import com.hyperlocalmart.town.dto.request.AdminAuditAppendRequest;
import com.hyperlocalmart.town.dto.response.AdminAuditEntryResponse;
import com.hyperlocalmart.town.entity.TownHistory;
import com.hyperlocalmart.town.repository.TownHistoryRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AdminAuditService implements AdminAuditor {

    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {};

    private final TownHistoryRepository townHistoryRepository;
    private final ObjectMapper objectMapper;
    private final UserClient userClient;

    @Override
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(
            String screenKey,
            String action,
            String changeSummary,
            UUID actorUserId,
            String actorRole,
            UUID townId,
            String entityType,
            UUID entityId,
            Object before,
            Object after) {
        try {
            if (actorUserId == null || screenKey == null || screenKey.isBlank() || action == null || action.isBlank()) {
                return;
            }
            TownHistory row = TownHistory.builder()
                    .screenKey(screenKey.trim())
                    .action(action.trim())
                    .changeSummary(trimTo(changeSummary, 500))
                    .actorUserId(actorUserId)
                    .actorRole(trimTo(actorRole, 50))
                    .actorName(trimTo(resolveActorName(actorUserId, null), 120))
                    .townId(townId)
                    .entityType(trimTo(entityType, 100))
                    .entityId(entityId)
                    .beforeSnapshot(asMap(before))
                    .afterSnapshot(asMap(after))
                    .createdAt(Instant.now())
                    .build();
            townHistoryRepository.save(row);
        } catch (Exception ex) {
            log.warn("Admin audit write failed screen={} action={}: {}", screenKey, action, ex.getMessage());
        }
    }

    @Override
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(AdminAuditAppendRequest request) {
        if (request == null) {
            return;
        }
        try {
            if (request.getActorUserId() == null
                    || request.getScreenKey() == null
                    || request.getScreenKey().isBlank()
                    || request.getAction() == null
                    || request.getAction().isBlank()) {
                return;
            }
            TownHistory row = TownHistory.builder()
                    .screenKey(request.getScreenKey().trim())
                    .action(request.getAction().trim())
                    .changeSummary(trimTo(request.getChangeSummary(), 500))
                    .actorUserId(request.getActorUserId())
                    .actorRole(trimTo(request.getActorRole(), 50))
                    .actorName(trimTo(resolveActorName(request.getActorUserId(), request.getActorName()), 120))
                    .townId(request.getTownId())
                    .entityType(trimTo(request.getEntityType(), 100))
                    .entityId(request.getEntityId())
                    .beforeSnapshot(asMap(request.getBeforeSnapshot()))
                    .afterSnapshot(asMap(request.getAfterSnapshot()))
                    .changeLines(sanitizeChangeLines(request.getChangeLines()))
                    .createdAt(Instant.now())
                    .build();
            townHistoryRepository.save(row);
        } catch (Exception ex) {
            log.warn(
                    "Admin audit write failed screen={} action={}: {}",
                    request.getScreenKey(),
                    request.getAction(),
                    ex.getMessage());
        }
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<AdminAuditEntryResponse> list(
            String screenKey,
            UUID townId,
            int page,
            int size,
            Instant from,
            Instant to,
            String q,
            List<String> actions,
            List<String> summaryPrefixes) {
        return list(screenKey, townId, false, page, size, from, to, q, actions, summaryPrefixes, false);
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<AdminAuditEntryResponse> list(
            String screenKey,
            UUID townId,
            boolean starterOnly,
            int page,
            int size,
            Instant from,
            Instant to,
            String q,
            List<String> actions,
            List<String> summaryPrefixes) {
        return list(screenKey, townId, starterOnly, page, size, from, to, q, actions, summaryPrefixes, false);
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<AdminAuditEntryResponse> list(
            String screenKey,
            UUID townId,
            boolean starterOnly,
            int page,
            int size,
            Instant from,
            Instant to,
            String q,
            List<String> actions,
            List<String> summaryPrefixes,
            boolean homeServicesOnly) {
        int safeSize = Math.min(Math.max(size, 1), 50);
        int safePage = Math.max(page, 0);
        var pageable = PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt"));
        var result = townHistoryRepository.findAll(
                filter(screenKey, townId, starterOnly, from, to, q, actions, summaryPrefixes, homeServicesOnly),
                pageable);
        Map<UUID, String> actorNames = resolveActorNames(result.getContent());
        return PageResponse.<AdminAuditEntryResponse>builder()
                .items(result.getContent().stream().map(row -> toResponse(row, actorNames)).toList())
                .page(result.getNumber())
                .size(result.getSize())
                .totalElements(result.getTotalElements())
                .totalPages(result.getTotalPages())
                .build();
    }

    private static Specification<TownHistory> filter(
            String screenKey,
            UUID townId,
            boolean starterOnly,
            Instant from,
            Instant to,
            String q,
            List<String> actions,
            List<String> summaryPrefixes,
            boolean homeServicesOnly) {
        return (root, query, cb) -> {
            var predicates = new ArrayList<Predicate>();
            predicates.add(cb.equal(root.get("screenKey"), screenKey));
            if (actions != null && !actions.isEmpty()) {
                predicates.add(root.get("action").in(actions));
            }
            if (summaryPrefixes != null && !summaryPrefixes.isEmpty()) {
                var prefixMatch = summaryPrefixes.stream()
                        .filter(p -> p != null && !p.isBlank())
                        .map(p -> cb.like(
                                cb.lower(cb.coalesce(root.get("changeSummary"), "")),
                                escapeLike(p.trim().toLowerCase(java.util.Locale.ROOT)) + "%",
                                '\\'))
                        .toArray(Predicate[]::new);
                if (prefixMatch.length > 0) {
                    predicates.add(cb.or(prefixMatch));
                }
            }
            if (starterOnly) {
                predicates.add(cb.isNull(root.get("townId")));
            } else if (townId != null) {
                predicates.add(cb.equal(root.get("townId"), townId));
            }
            if (from != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from));
            }
            if (to != null) {
                predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to));
            }
            String needle = q == null ? "" : q.trim().replace("%", "").replace("_", "");
            if (!needle.isEmpty()) {
                predicates.add(cb.like(cb.lower(cb.coalesce(root.get("changeSummary"), "")),
                        "%" + needle.toLowerCase() + "%"));
            }
            if (homeServicesOnly) {
                var summary = cb.lower(cb.coalesce(root.get("changeSummary"), ""));
                predicates.add(cb.or(
                        cb.like(summary, "%home services%"),
                        cb.like(summary, "%instaassist%")));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }

    @Override
    public Map<String, Object> snapshot(Object value) {
        return asMap(value);
    }

    private AdminAuditEntryResponse toResponse(TownHistory row, Map<UUID, String> actorNames) {
        String summary = row.getChangeSummary();
        Map<String, Object> before = row.getBeforeSnapshot();
        Map<String, Object> after = row.getAfterSnapshot();
        if (before != null && after != null && !before.isEmpty() && !after.isEmpty()) {
            if ("town-settings".equals(row.getScreenKey())) {
                summary = TownConfigService.settingsChangeSummary(null, before, after);
            } else if ("settings".equals(row.getScreenKey())) {
                summary = PlatformSettingsService.settingsChangeSummary(before, after);
            } else if (summary == null || summary.isBlank()
                    || "Updated settings".equalsIgnoreCase(summary.trim())) {
                summary = TownConfigService.settingsChangeSummary(null, before, after);
            }
        } else if (summary == null || summary.isBlank() || "Updated settings".equalsIgnoreCase(summary.trim())) {
            summary = TownConfigService.settingsChangeSummary(null, before, after);
        }
        List<String> changeLines = buildChangeLines(row, before, after, summary);
        return AdminAuditEntryResponse.builder()
                .id(row.getId())
                .screenKey(row.getScreenKey())
                .action(row.getAction())
                .changeSummary(summary)
                .changeLines(changeLines)
                .actorUserId(row.getActorUserId())
                .actorRole(row.getActorRole())
                .actorName(displayActorName(row, actorNames))
                .townId(row.getTownId())
                .entityType(row.getEntityType())
                .entityId(row.getEntityId())
                .createdAt(row.getCreatedAt())
                .beforeSnapshot(before)
                .afterSnapshot(after)
                .build();
    }

    private List<String> buildChangeLines(
            TownHistory row,
            Map<String, Object> before,
            Map<String, Object> after,
            String summary) {
        if (row.getChangeLines() != null && !row.getChangeLines().isEmpty()) {
            return row.getChangeLines();
        }
        if ("town-settings".equals(row.getScreenKey()) && before != null && after != null) {
            List<String> parts = TownConfigService.settingsChangeParts(before, after);
            if (!parts.isEmpty()) {
                return parts;
            }
        }
        if ("settings".equals(row.getScreenKey()) && before != null && after != null) {
            List<String> parts = PlatformSettingsService.settingsChangeParts(before, after);
            if (!parts.isEmpty()) {
                return parts;
            }
        }
        if ("memberships".equals(row.getScreenKey()) && before != null && after != null) {
            List<String> parts = PlatformSettingsService.membershipChangeLines(before, after);
            if (!parts.isEmpty()) {
                return parts;
            }
        }
        if ("home-services".equals(row.getScreenKey()) && before != null && after != null) {
            List<String> parts = HomeServicesAuditFormat.catalogChangeLines(before, after);
            if (!parts.isEmpty()) {
                return parts;
            }
        }
        if ("home-services-settings".equals(row.getScreenKey()) && before != null && after != null) {
            List<String> parts = HomeServicesAuditFormat.settingsChangeLines(before, after);
            if (!parts.isEmpty()) {
                return parts;
            }
        }
        if ("catalog".equals(row.getScreenKey())) {
            List<String> parts = CatalogAuditFormat.changeParts(before, after);
            if (!parts.isEmpty()) {
                return parts;
            }
            List<String> fromSummary = CatalogAuditFormat.summaryTail(summary);
            if (!fromSummary.isEmpty()) {
                return fromSummary;
            }
        }
        if ("town-incentives".equals(row.getScreenKey()) && before != null && after != null) {
            List<String> parts = DeliveryPayoutAuditFormat.changeParts(before, after);
            if (!parts.isEmpty()) {
                return parts;
            }
        }
        String text = summary == null ? "" : summary.trim();
        if (text.isEmpty()) {
            return List.of();
        }
        return List.of(text);
    }

    private Map<String, Object> asMap(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Map<?, ?> raw) {
            Map<String, Object> copy = new LinkedHashMap<>();
            raw.forEach((k, v) -> {
                if (k != null) {
                    copy.put(String.valueOf(k), v);
                }
            });
            return copy;
        }
        try {
            return objectMapper.convertValue(value, MAP);
        } catch (IllegalArgumentException ex) {
            return Map.of("value", String.valueOf(value));
        }
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    private static String trimTo(String value, int max) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.length() <= max ? trimmed : trimmed.substring(0, max);
    }

    private String resolveActorName(UUID actorUserId, String provided) {
        if (provided != null && !provided.isBlank()) {
            return provided.trim();
        }
        if (actorUserId == null) {
            return null;
        }
        UserClient.ActorProfile profile = userClient.findActor(actorUserId);
        return AdminAuditActorNames.formatProfile(profile);
    }

    private Map<UUID, String> resolveActorNames(List<TownHistory> rows) {
        Map<UUID, String> out = new HashMap<>();
        for (TownHistory row : rows) {
            if (row.getActorUserId() == null) {
                continue;
            }
            if (row.getActorName() != null && !row.getActorName().isBlank()) {
                out.putIfAbsent(row.getActorUserId(), row.getActorName().trim());
                continue;
            }
            UUID id = row.getActorUserId();
            if (out.containsKey(id)) {
                continue;
            }
            String name = AdminAuditActorNames.formatProfile(userClient.findActor(id));
            if (name != null && !name.isBlank()) {
                out.put(id, name);
            }
        }
        return out;
    }

    private static String displayActorName(TownHistory row, Map<UUID, String> resolved) {
        if (row.getActorName() != null && !row.getActorName().isBlank()) {
            return row.getActorName().trim();
        }
        if (row.getActorUserId() != null) {
            String cached = resolved.get(row.getActorUserId());
            if (cached != null && !cached.isBlank()) {
                return cached;
            }
        }
        return fallbackActorLabel(row.getActorRole());
    }

    private static String fallbackActorLabel(String actorRole) {
        if (actorRole == null || actorRole.isBlank()) {
            return "Admin";
        }
        String role = actorRole.trim().replace('_', ' ');
        if ("SUPER ADMIN".equalsIgnoreCase(role)) {
            return "Super admin";
        }
        return role.substring(0, 1).toUpperCase() + role.substring(1).toLowerCase();
    }

    private static List<String> sanitizeChangeLines(List<String> lines) {
        if (lines == null || lines.isEmpty()) {
            return null;
        }
        List<String> out = new ArrayList<>();
        for (String line : lines) {
            if (line == null) {
                continue;
            }
            String trimmed = line.trim();
            if (!trimmed.isEmpty()) {
                out.add(trimmed.length() <= 300 ? trimmed : trimmed.substring(0, 297) + "...");
            }
        }
        return out.isEmpty() ? null : out;
    }
}
