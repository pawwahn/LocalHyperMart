package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.client.OrderHomeServiceClient;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianSecurityDepositRefundPaidRequest;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianSecurityDepositRefundRequestBody;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianSecurityDepositRefundView;
import com.hyperlocalmart.user.entity.ServiceTechnicianProfile;
import com.hyperlocalmart.user.entity.ServiceTechnicianSecurityDepositRefundRequest;
import com.hyperlocalmart.user.entity.ServiceTechnicianSecurityDepositRefundStatus;
import com.hyperlocalmart.user.repository.ServiceTechnicianProfileRepository;
import com.hyperlocalmart.user.repository.ServiceTechnicianSecurityDepositRefundRequestRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ServiceTechnicianSecurityDepositRefundService {

    private final ServiceTechnicianProfileRepository profileRepository;
    private final ServiceTechnicianSecurityDepositRefundRequestRepository refundRepository;
    private final ServiceTechnicianSecurityService securityService;
    private final OrderHomeServiceClient orderHomeServiceClient;

    @Transactional
    public ServiceTechnicianSecurityDepositRefundView requestRefund(
            UUID userId, ServiceTechnicianSecurityDepositRefundRequestBody body) {
        ServiceTechnicianProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Service technician profile not found"));
        refundRepository.findFirstByUserIdAndStatus(userId, ServiceTechnicianSecurityDepositRefundStatus.REQUESTED)
                .ifPresent(row -> {
                    throw new BusinessException(
                            ErrorCode.CONFLICT, "You already have a pending security deposit refund request");
                });
        if (profile.isOnlineStatus()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Go offline before requesting a deposit refund");
        }
        if (orderHomeServiceClient.hasOpenTechnicianJob(userId)) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Finish your active job before requesting a deposit refund");
        }
        BigDecimal balance = profile.getSecurityDepositBalance() == null
                ? BigDecimal.ZERO
                : profile.getSecurityDepositBalance();
        if (balance.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "No security deposit balance to refund");
        }
        ServiceTechnicianSecurityService.SecurityDepositRefundBreakdown breakdown =
                securityService.summarizeRefundBreakdown(profile.getUserId(), balance);
        BigDecimal netRefund = breakdown.netRefundable().setScale(2, RoundingMode.HALF_UP);
        if (netRefund.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Your deposit balance is zero after penalties — nothing to refund");
        }
        if (netRefund.compareTo(balance.setScale(2, RoundingMode.HALF_UP)) != 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Deposit balance changed — refresh and try again");
        }
        Instant now = Instant.now();
        String note = body == null || body.getNote() == null ? null : body.getNote().trim();
        if (note != null && note.isEmpty()) {
            note = null;
        }
        ServiceTechnicianSecurityDepositRefundRequest saved =
                refundRepository.save(ServiceTechnicianSecurityDepositRefundRequest.builder()
                        .userId(profile.getUserId())
                        .profileId(profile.getId())
                        .townId(profile.getTownId())
                        .requestedAmount(netRefund)
                        .grossCollectedAmount(breakdown.grossCollected())
                        .penaltiesDeductedAmount(breakdown.penaltiesDeducted())
                        .penaltyTripCount(breakdown.penaltyTripCount())
                        .status(ServiceTechnicianSecurityDepositRefundStatus.REQUESTED)
                        .workerNote(note)
                        .requestedAt(now)
                        .build());
        return toView(saved, profile);
    }

    @Transactional(readOnly = true)
    public ServiceTechnicianSecurityDepositRefundView currentForTechnician(UUID userId) {
        ServiceTechnicianProfile profile = profileRepository.findByUserId(userId).orElse(null);
        if (profile == null) {
            return null;
        }
        return refundRepository.findFirstByUserIdAndStatus(userId, ServiceTechnicianSecurityDepositRefundStatus.REQUESTED)
                .map(row -> toView(row, profile))
                .orElse(null);
    }

    @Transactional(readOnly = true)
    public ServiceTechnicianSecurityDepositRefundView previewRefund(UUID userId) {
        ServiceTechnicianProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Service technician profile not found"));
        BigDecimal balance = profile.getSecurityDepositBalance() == null
                ? BigDecimal.ZERO
                : profile.getSecurityDepositBalance();
        ServiceTechnicianSecurityService.SecurityDepositRefundBreakdown breakdown =
                securityService.summarizeRefundBreakdown(userId, balance);
        return ServiceTechnicianSecurityDepositRefundView.builder()
                .userId(userId)
                .townId(profile.getTownId())
                .displayName(profile.getDisplayName())
                .requestedAmount(breakdown.netRefundable())
                .grossCollectedAmount(breakdown.grossCollected())
                .penaltiesDeductedAmount(breakdown.penaltiesDeducted())
                .penaltyTripCount(breakdown.penaltyTripCount())
                .currentDepositBalance(balance)
                .build();
    }

    @Transactional(readOnly = true)
    public List<ServiceTechnicianSecurityDepositRefundView> listRequested(UUID townId) {
        List<ServiceTechnicianSecurityDepositRefundRequest> rows = townId == null
                ? refundRepository.findByStatusOrderByRequestedAtAsc(
                        ServiceTechnicianSecurityDepositRefundStatus.REQUESTED)
                : refundRepository.findByTownIdAndStatusOrderByRequestedAtAsc(
                        townId, ServiceTechnicianSecurityDepositRefundStatus.REQUESTED);
        return rows.stream()
                .map(row -> {
                    ServiceTechnicianProfile profile = profileRepository.findByUserId(row.getUserId()).orElse(null);
                    return toView(row, profile);
                })
                .toList();
    }

    @Transactional
    public ServiceTechnicianSecurityDepositRefundView applyPaid(ServiceTechnicianSecurityDepositRefundPaidRequest request) {
        ServiceTechnicianSecurityDepositRefundRequest row = refundRepository.findById(request.getRefundRequestId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Refund request not found"));
        if (row.getStatus() == ServiceTechnicianSecurityDepositRefundStatus.PAID) {
            if (request.getSettlementId().equals(row.getSettlementId())) {
                ServiceTechnicianProfile profile = profileRepository.findByUserId(row.getUserId()).orElse(null);
                return toView(row, profile);
            }
            throw new BusinessException(ErrorCode.CONFLICT, "Refund request is already paid on another settlement");
        }
        if (row.getStatus() == ServiceTechnicianSecurityDepositRefundStatus.CANCELLED) {
            throw new BusinessException(ErrorCode.CONFLICT, "Refund request was cancelled");
        }
        ServiceTechnicianProfile profile = profileRepository.findByUserId(row.getUserId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Service technician profile not found"));
        securityService.debitDepositForRefundPayout(profile, row.getRequestedAmount(), request.getSettlementId());
        Instant now = Instant.now();
        row.setStatus(ServiceTechnicianSecurityDepositRefundStatus.PAID);
        row.setPayoutAmount(row.getRequestedAmount());
        row.setSettlementId(request.getSettlementId());
        row.setPaidAt(now);
        refundRepository.save(row);
        profile = profileRepository.findByUserId(row.getUserId()).orElse(profile);
        return toView(row, profile);
    }

    private ServiceTechnicianSecurityDepositRefundView toView(
            ServiceTechnicianSecurityDepositRefundRequest row, ServiceTechnicianProfile profile) {
        BigDecimal balance = profile == null || profile.getSecurityDepositBalance() == null
                ? BigDecimal.ZERO
                : profile.getSecurityDepositBalance();
        String name = profile == null ? "Technician" : profile.getDisplayName();
        return ServiceTechnicianSecurityDepositRefundView.builder()
                .id(row.getId())
                .userId(row.getUserId())
                .townId(row.getTownId())
                .displayName(name)
                .requestedAmount(row.getRequestedAmount())
                .grossCollectedAmount(row.getGrossCollectedAmount())
                .penaltiesDeductedAmount(row.getPenaltiesDeductedAmount())
                .penaltyTripCount(row.getPenaltyTripCount())
                .currentDepositBalance(balance)
                .status(row.getStatus().name())
                .workerNote(row.getWorkerNote())
                .settlementId(row.getSettlementId())
                .requestedAt(row.getRequestedAt())
                .paidAt(row.getPaidAt())
                .build();
    }
}