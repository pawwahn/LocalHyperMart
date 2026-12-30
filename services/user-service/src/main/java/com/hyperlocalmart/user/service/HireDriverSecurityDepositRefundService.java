package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.client.OrderDriverHireClient;
import com.hyperlocalmart.user.dto.request.HireDriverSecurityDepositRefundPaidRequest;
import com.hyperlocalmart.user.dto.request.HireDriverSecurityDepositRefundRequestBody;
import com.hyperlocalmart.user.dto.response.HireDriverSecurityDepositRefundView;
import com.hyperlocalmart.user.entity.HireDriverProfile;
import com.hyperlocalmart.user.entity.HireDriverSecurityDepositRefundRequest;
import com.hyperlocalmart.user.entity.HireDriverSecurityDepositRefundStatus;
import com.hyperlocalmart.user.repository.HireDriverProfileRepository;
import com.hyperlocalmart.user.repository.HireDriverSecurityDepositRefundRequestRepository;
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
public class HireDriverSecurityDepositRefundService {

    private final HireDriverProfileRepository profileRepository;
    private final HireDriverSecurityDepositRefundRequestRepository refundRepository;
    private final HireDriverSecurityService securityService;
    private final OrderDriverHireClient orderDriverHireClient;

    @Transactional
    public HireDriverSecurityDepositRefundView requestRefund(UUID userId, HireDriverSecurityDepositRefundRequestBody body) {
        HireDriverProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver profile not found"));
        refundRepository.findFirstByUserIdAndStatus(userId, HireDriverSecurityDepositRefundStatus.REQUESTED)
                .ifPresent(row -> {
                    throw new BusinessException(ErrorCode.CONFLICT, "You already have a pending security deposit refund request");
                });
        if (profile.isOnlineStatus()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Go offline before requesting a deposit refund");
        }
        if (orderDriverHireClient.hasOpenDriverAssignment(userId)) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Finish or hand off your active trip before requesting a deposit refund");
        }
        BigDecimal balance = profile.getSecurityDepositBalance() == null
                ? BigDecimal.ZERO
                : profile.getSecurityDepositBalance();
        if (balance.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "No security deposit balance to refund");
        }
        HireDriverSecurityService.SecurityDepositRefundBreakdown breakdown =
                securityService.summarizeRefundBreakdown(profile.getUserId(), balance);
        BigDecimal netRefund = breakdown.netRefundable().setScale(2, RoundingMode.HALF_UP);
        if (netRefund.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Your deposit balance is zero after accepted-but-not-attended penalties — nothing to refund");
        }
        if (netRefund.compareTo(balance.setScale(2, RoundingMode.HALF_UP)) != 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Deposit balance changed — refresh and try again");
        }
        Instant now = Instant.now();
        String note = body == null || body.getNote() == null ? null : body.getNote().trim();
        if (note != null && note.isEmpty()) {
            note = null;
        }
        HireDriverSecurityDepositRefundRequest saved = refundRepository.save(HireDriverSecurityDepositRefundRequest.builder()
                .userId(profile.getUserId())
                .profileId(profile.getId())
                .townId(profile.getTownId())
                .requestedAmount(netRefund)
                .grossCollectedAmount(breakdown.grossCollected())
                .penaltiesDeductedAmount(breakdown.penaltiesDeducted())
                .penaltyTripCount(breakdown.penaltyTripCount())
                .status(HireDriverSecurityDepositRefundStatus.REQUESTED)
                .driverNote(note)
                .requestedAt(now)
                .build());
        return toView(saved, profile);
    }

    @Transactional(readOnly = true)
    public HireDriverSecurityDepositRefundView currentForDriver(UUID userId) {
        HireDriverProfile profile = profileRepository.findByUserId(userId).orElse(null);
        if (profile == null) {
            return null;
        }
        return refundRepository.findFirstByUserIdAndStatus(userId, HireDriverSecurityDepositRefundStatus.REQUESTED)
                .map(row -> toView(row, profile))
                .orElse(null);
    }

    @Transactional(readOnly = true)
    public List<HireDriverSecurityDepositRefundView> listRequested(UUID townId) {
        List<HireDriverSecurityDepositRefundRequest> rows = townId == null
                ? refundRepository.findByStatusOrderByRequestedAtAsc(HireDriverSecurityDepositRefundStatus.REQUESTED)
                : refundRepository.findByTownIdAndStatusOrderByRequestedAtAsc(
                        townId, HireDriverSecurityDepositRefundStatus.REQUESTED);
        return rows.stream()
                .map(row -> {
                    HireDriverProfile profile = profileRepository.findByUserId(row.getUserId()).orElse(null);
                    return toView(row, profile);
                })
                .toList();
    }

    @Transactional
    public HireDriverSecurityDepositRefundView applyPaid(HireDriverSecurityDepositRefundPaidRequest request) {
        HireDriverSecurityDepositRefundRequest row = refundRepository.findById(request.getRefundRequestId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Refund request not found"));
        if (row.getStatus() == HireDriverSecurityDepositRefundStatus.PAID) {
            if (request.getSettlementId().equals(row.getSettlementId())) {
                HireDriverProfile profile = profileRepository.findByUserId(row.getUserId()).orElse(null);
                return toView(row, profile);
            }
            throw new BusinessException(ErrorCode.CONFLICT, "Refund request is already paid on another settlement");
        }
        if (row.getStatus() == HireDriverSecurityDepositRefundStatus.CANCELLED) {
            throw new BusinessException(ErrorCode.CONFLICT, "Refund request was cancelled");
        }
        HireDriverProfile profile = profileRepository.findByUserId(row.getUserId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver profile not found"));
        BigDecimal payout = securityService.debitDepositForRefundPayout(
                profile, row.getRequestedAmount(), request.getSettlementId());
        Instant now = Instant.now();
        row.setStatus(HireDriverSecurityDepositRefundStatus.PAID);
        row.setPayoutAmount(payout);
        row.setSettlementId(request.getSettlementId());
        row.setPaidAt(now);
        refundRepository.save(row);
        profile = profileRepository.findByUserId(row.getUserId()).orElse(profile);
        return toView(row, profile);
    }

    private HireDriverSecurityDepositRefundView toView(
            HireDriverSecurityDepositRefundRequest row, HireDriverProfile profile) {
        BigDecimal balance = profile == null || profile.getSecurityDepositBalance() == null
                ? BigDecimal.ZERO
                : profile.getSecurityDepositBalance();
        String name = profile == null ? "Driver" : profile.getDisplayName();
        return HireDriverSecurityDepositRefundView.builder()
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
                .driverNote(row.getDriverNote())
                .settlementId(row.getSettlementId())
                .requestedAt(row.getRequestedAt())
                .paidAt(row.getPaidAt())
                .build();
    }
}