package com.hyperlocalmart.town.service;

import com.hyperlocalmart.town.dto.request.AdminAuditAppendRequest;
import com.hyperlocalmart.town.entity.PlatformHomeServicesSettings;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HomeServicesAuditRecorder {

    private final AdminAuditor adminAuditor;

    public void recordCatalog(UUID actorId, UUID townId, Map<String, Object> before, Map<String, Object> after) {
        List<String> lines = HomeServicesAuditFormat.catalogChangeLines(before, after);
        if (lines.isEmpty() || actorId == null) {
            return;
        }
        AdminAuditAppendRequest request = new AdminAuditAppendRequest();
        request.setScreenKey("home-services");
        request.setAction(townId == null ? "UPDATE_HOME_SERVICE_CATALOG" : "UPDATE_HOME_SERVICE_TOWN_CATALOG");
        request.setChangeSummary(HomeServicesAuditFormat.summary(lines));
        request.setActorUserId(actorId);
        request.setActorRole("SUPER_ADMIN");
        request.setTownId(townId);
        request.setEntityType("HOME_SERVICE_CATALOG");
        request.setBeforeSnapshot(HomeServicesAuditFormat.compactCatalog(before));
        request.setAfterSnapshot(HomeServicesAuditFormat.compactCatalog(after));
        request.setChangeLines(lines);
        adminAuditor.record(request);
    }

    public Map<String, Object> settingsSnapshot(PlatformHomeServicesSettings row) {
        return HomeServicesAuditFormat.settingsSnapshot(row);
    }

    public void recordSettings(
            UUID actorId,
            PlatformHomeServicesSettings before,
            PlatformHomeServicesSettings after) {
        recordSettings(
                actorId,
                HomeServicesAuditFormat.settingsSnapshot(before),
                HomeServicesAuditFormat.settingsSnapshot(after));
    }

    public void recordSettings(UUID actorId, Map<String, Object> before, Map<String, Object> after) {
        List<String> lines = HomeServicesAuditFormat.settingsChangeLines(before, after);
        if (lines.isEmpty() || actorId == null) {
            return;
        }
        AdminAuditAppendRequest request = new AdminAuditAppendRequest();
        request.setScreenKey("home-services-settings");
        request.setAction("UPDATE_HOME_SERVICE_SETTINGS");
        request.setChangeSummary(HomeServicesAuditFormat.summary(lines));
        request.setActorUserId(actorId);
        request.setActorRole("SUPER_ADMIN");
        request.setEntityType("HOME_SERVICE_SETTINGS");
        request.setBeforeSnapshot(before);
        request.setAfterSnapshot(after);
        request.setChangeLines(lines);
        adminAuditor.record(request);
    }
}
