package com.hyperlocalmart.town.service;

import com.hyperlocalmart.town.entity.PlatformHomeServicesSettings;
import com.hyperlocalmart.town.repository.PlatformHomeServicesSettingsRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PlatformHomeServicesSettingsService {

    private final PlatformHomeServicesSettingsRepository repository;

    @Transactional
    public PlatformHomeServicesSettings get() {
        List<PlatformHomeServicesSettings> rows = repository.findAll();
        if (!rows.isEmpty()) {
            return rows.getFirst();
        }
        return repository.save(defaults());
    }

    private static PlatformHomeServicesSettings defaults() {
        PlatformHomeServicesSettings row = new PlatformHomeServicesSettings();
        row.setId(UUID.randomUUID());
        row.setHomeServicesMasterEnabled(false);
        row.setServicesCodEnabled(true);
        row.setServicesUpiEnabled(true);
        row.setServicesPlatformFeeFlat(BigDecimal.ZERO.setScale(2));
        row.setServicesBookingFeeFlat(BigDecimal.ZERO.setScale(2));
        row.setServicesCodSurchargeAmount(BigDecimal.ZERO.setScale(2));
        row.setServicesFreeCancelBeforeTravel(true);
        row.setHubWalkInEnabled(false);
        row.setFemaleHelperEnabled(false);
        row.setWarrantyDays(30);
        row.setLabourCommissionPercent(new BigDecimal("15.00"));
        row.setInstaAssistBuyerCommissionPercent(BigDecimal.ZERO.setScale(2));
        row.setInstaAssistLabourCommissionPercent(new BigDecimal("15.00"));
        row.setHubTechnicianApprovalEnabled(false);
        row.setInviteRingMinutes(2);
        row.setCatalogJson(new LinkedHashMap<>());
        row.setUpdatedAt(Instant.now());
        return row;
    }

    @Transactional
    public PlatformHomeServicesSettings update(UpdateCommand command, UUID actorId) {
        PlatformHomeServicesSettings row = get();
        if (row == null) {
            row = new PlatformHomeServicesSettings();
            row.setId(UUID.randomUUID());
            row.setCatalogJson(new LinkedHashMap<>());
        }
        if (command.homeServicesMasterEnabled() != null) {
            row.setHomeServicesMasterEnabled(command.homeServicesMasterEnabled());
        }
        if (command.servicesCodEnabled() != null) {
            row.setServicesCodEnabled(command.servicesCodEnabled());
        }
        if (command.servicesUpiEnabled() != null) {
            row.setServicesUpiEnabled(command.servicesUpiEnabled());
        }
        if (command.servicesPlatformFeeFlat() != null) {
            row.setServicesPlatformFeeFlat(command.servicesPlatformFeeFlat());
        }
        if (command.servicesBookingFeeFlat() != null) {
            row.setServicesBookingFeeFlat(command.servicesBookingFeeFlat());
        }
        if (command.servicesCodSurchargeAmount() != null) {
            row.setServicesCodSurchargeAmount(command.servicesCodSurchargeAmount());
        }
        if (command.servicesFreeCancelBeforeTravel() != null) {
            row.setServicesFreeCancelBeforeTravel(command.servicesFreeCancelBeforeTravel());
        }
        if (command.hubWalkInEnabled() != null) {
            row.setHubWalkInEnabled(command.hubWalkInEnabled());
        }
        if (command.femaleHelperEnabled() != null) {
            row.setFemaleHelperEnabled(command.femaleHelperEnabled());
        }
        if (command.warrantyDays() != null) {
            row.setWarrantyDays(command.warrantyDays());
        }
        if (command.labourCommissionPercent() != null) {
            row.setLabourCommissionPercent(percent(command.labourCommissionPercent()));
        }
        if (command.instaAssistBuyerCommissionPercent() != null) {
            row.setInstaAssistBuyerCommissionPercent(percent(command.instaAssistBuyerCommissionPercent()));
        }
        if (command.instaAssistLabourCommissionPercent() != null) {
            row.setInstaAssistLabourCommissionPercent(percent(command.instaAssistLabourCommissionPercent()));
        }
        if (command.hubTechnicianApprovalEnabled() != null) {
            row.setHubTechnicianApprovalEnabled(command.hubTechnicianApprovalEnabled());
        }
        if (command.inviteRingMinutes() != null) {
            int minutes = command.inviteRingMinutes();
            row.setInviteRingMinutes(Math.max(1, Math.min(60, minutes)));
        }
        if (command.catalogJson() != null) {
            row.setCatalogJson(command.catalogJson());
        }
        row.setUpdatedAt(Instant.now());
        row.setUpdatedBy(actorId);
        return repository.save(row);
    }

    public record UpdateCommand(
            Boolean homeServicesMasterEnabled,
            Boolean servicesCodEnabled,
            Boolean servicesUpiEnabled,
            BigDecimal servicesPlatformFeeFlat,
            BigDecimal servicesBookingFeeFlat,
            BigDecimal servicesCodSurchargeAmount,
            Boolean servicesFreeCancelBeforeTravel,
            Boolean hubWalkInEnabled,
            Boolean femaleHelperEnabled,
            Integer warrantyDays,
            BigDecimal labourCommissionPercent,
            BigDecimal instaAssistBuyerCommissionPercent,
            BigDecimal instaAssistLabourCommissionPercent,
            Boolean hubTechnicianApprovalEnabled,
            Integer inviteRingMinutes,
            Map<String, Object> catalogJson) {
    }

    static BigDecimal percent(BigDecimal raw) {
        BigDecimal value = raw == null ? BigDecimal.ZERO : raw;
        if (value.compareTo(BigDecimal.ZERO) < 0 || value.compareTo(new BigDecimal("100")) > 0) {
            throw new com.hyperlocalmart.common.exception.BusinessException(
                    com.hyperlocalmart.common.exception.ErrorCode.VALIDATION_ERROR,
                    "Commission must be 0 to 100 percent");
        }
        return value.setScale(2, java.math.RoundingMode.HALF_UP);
    }
}
