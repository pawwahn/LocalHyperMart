package com.hyperlocalmart.town.web;

import com.hyperlocalmart.common.api.ApiResponse;
import com.hyperlocalmart.town.entity.PlatformHomeServicesSettings;
import com.hyperlocalmart.town.service.HomeServicesAuditRecorder;
import com.hyperlocalmart.town.service.PlatformHomeServicesSettingsService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/home-services/settings")
@RequiredArgsConstructor
public class PlatformHomeServicesController {

    private final PlatformHomeServicesSettingsService settingsService;
    private final HomeServicesAuditRecorder auditRecorder;

    @GetMapping
    public ResponseEntity<ApiResponse<PlatformHomeServicesSettings>> get(HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformStaff(httpRequest);
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, settingsService.get()));
    }

    @PutMapping
    public ResponseEntity<ApiResponse<PlatformHomeServicesSettings>> put(
            @RequestBody UpdateRequest request,
            HttpServletRequest httpRequest) {
        AdminAuth.requirePlatformWrite(httpRequest);
        UUID actorId = AdminAuth.requireUserId(httpRequest);
        Map<String, Object> before = auditRecorder.settingsSnapshot(settingsService.get());
        PlatformHomeServicesSettings saved = settingsService.update(
                new PlatformHomeServicesSettingsService.UpdateCommand(
                        request.getHomeServicesMasterEnabled(),
                        request.getServicesCodEnabled(),
                        request.getServicesUpiEnabled(),
                        request.getServicesPlatformFeeFlat(),
                        request.getServicesBookingFeeFlat(),
                        request.getServicesCodSurchargeAmount(),
                        request.getServicesFreeCancelBeforeTravel(),
                        request.getHubWalkInEnabled(),
                        request.getFemaleHelperEnabled(),
                        request.getWarrantyDays(),
                        request.getLabourCommissionPercent(),
                        request.getInstaAssistBuyerCommissionPercent(),
                        request.getInstaAssistLabourCommissionPercent(),
                        request.getHubTechnicianApprovalEnabled(),
                        request.getInviteRingMinutes(),
                        request.getCatalogJson()),
                actorId);
        auditRecorder.recordSettings(actorId, before, auditRecorder.settingsSnapshot(saved));
        return ResponseEntity.ok(ApiResponses.ok(httpRequest, saved));
    }

    @Data
    public static class UpdateRequest {
        private Boolean homeServicesMasterEnabled;
        private Boolean servicesCodEnabled;
        private Boolean servicesUpiEnabled;
        private BigDecimal servicesPlatformFeeFlat;
        private BigDecimal servicesBookingFeeFlat;
        private BigDecimal servicesCodSurchargeAmount;
        private Boolean servicesFreeCancelBeforeTravel;
        private Boolean hubWalkInEnabled;
        private Boolean femaleHelperEnabled;
        private Integer warrantyDays;
        private BigDecimal labourCommissionPercent;
        private BigDecimal instaAssistBuyerCommissionPercent;
        private BigDecimal instaAssistLabourCommissionPercent;
        private Boolean hubTechnicianApprovalEnabled;
        private Integer inviteRingMinutes;
        private Map<String, Object> catalogJson;
    }
}
