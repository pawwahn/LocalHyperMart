package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.client.TownPlatformClient;
import com.hyperlocalmart.user.dto.request.HireDriverNoShowPenaltyRequest;
import com.hyperlocalmart.user.dto.response.HireDriverAcceptDutyEligibilityResponse;
import com.hyperlocalmart.user.dto.response.HireDriverNoShowPenaltyResponse;
import com.hyperlocalmart.user.dto.response.HireDriverSecurityLedgerItem;
import com.hyperlocalmart.user.entity.HireDriverProfile;
import com.hyperlocalmart.user.entity.HireDriverSecurityLedgerEntry;
import com.hyperlocalmart.user.repository.HireDriverProfileRepository;
import com.hyperlocalmart.user.repository.HireDriverSecurityLedgerRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HireDriverSecurityService {

    private final HireDriverProfileRepository profileRepository;
    private final HireDriverSecurityLedgerRepository ledgerRepository;
    private final TownPlatformClient townPlatformClient;

    @Transactional
    public void creditDepositFromSubscription(HireDriverProfile profile, BigDecimal amount, UUID purchaseId) {
        if (profile == null || amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        creditDeposit(profile, amount, purchaseId, "COLLECT_SUBSCRIPTION", "Refundable security deposit with subscription");
    }

    @Transactional
    public void creditDepositFromAcceptTopUp(HireDriverProfile profile, BigDecimal amount, UUID purchaseId) {
        if (profile == null || amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        creditDeposit(profile, amount, purchaseId, "COLLECT_ACCEPT_TOPUP", "Refundable security with accept top-up");
    }

    @Transactional
    public void creditDepositFromSecurityTopUp(HireDriverProfile profile, BigDecimal amount, UUID purchaseId) {
        if (profile == null || amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        creditDeposit(profile, amount, purchaseId, "COLLECT_DEPOSIT_TOPUP", "Refundable security deposit top-up");
    }

    private void creditDeposit(
            HireDriverProfile profile, BigDecimal amount, UUID purchaseId, String entryType, String note) {
        BigDecimal base = profile.getSecurityDepositBalance() == null
                ? BigDecimal.ZERO
                : profile.getSecurityDepositBalance();
        BigDecimal next = base.add(amount).setScale(2, RoundingMode.HALF_UP);
        profile.setSecurityDepositBalance(next);
        profileRepository.save(profile);
        ledgerRepository.save(HireDriverSecurityLedgerEntry.builder()
                .userId(profile.getUserId())
                .profileId(profile.getId())
                .townId(profile.getTownId())
                .entryType(entryType)
                .amount(amount.setScale(2, RoundingMode.HALF_UP))
                .balanceAfter(next)
                .orderId(purchaseId)
                .note(note)
                .createdAt(Instant.now())
                .build());
    }

    public BigDecimal depositTopUpDue(HireDriverProfile profile, UUID townId) {
        TownPlatformClient.DriverHireDutyPolicy policy = townPlatformClient.resolveDriverHireDutyPolicy(townId);
        BigDecimal required = policy.getSecurityDepositAmount() == null
                ? BigDecimal.ZERO
                : policy.getSecurityDepositAmount();
        if (required.compareTo(BigDecimal.ZERO) <= 0) {
            return BigDecimal.ZERO;
        }
        BigDecimal balance = profile.getSecurityDepositBalance() == null
                ? BigDecimal.ZERO
                : profile.getSecurityDepositBalance();
        BigDecimal due = required.subtract(balance);
        return due.compareTo(BigDecimal.ZERO) > 0
                ? due.setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
    }

    public HireDriverAcceptDutyEligibilityResponse resolveAcceptDutyEligibility(UUID userId, UUID townId) {
        HireDriverProfile profile = profileRepository.findByUserId(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver profile not found"));
        if (!townPlatformClient.resolveDriverHireSubscriptionModeEnabled(townId)) {
            TownPlatformClient.DriverHireDutyPolicy policy = townPlatformClient.resolveDriverHireDutyPolicy(townId);
            BigDecimal required = policy.getSecurityDepositAmount() == null
                    ? BigDecimal.ZERO
                    : policy.getSecurityDepositAmount();
            BigDecimal penalty = policy.getNoShowPenaltyAmount() == null
                    ? BigDecimal.ZERO
                    : policy.getNoShowPenaltyAmount();
            BigDecimal balance = profile.getSecurityDepositBalance() == null
                    ? BigDecimal.ZERO
                    : profile.getSecurityDepositBalance();
            BigDecimal topUpDue = depositTopUpDue(profile, townId);
            if (required.compareTo(BigDecimal.ZERO) > 0 && topUpDue.compareTo(BigDecimal.ZERO) > 0) {
                return HireDriverAcceptDutyEligibilityResponse.builder()
                        .eligible(false)
                        .message("Add ₹"
                                + topUpDue.toPlainString()
                                + " to your refundable security deposit before accepting trips")
                        .securityDepositBalance(balance)
                        .securityDepositRequired(required)
                        .topUpDue(topUpDue)
                        .noShowPenaltyAmount(penalty)
                        .build();
            }
            if (penalty.compareTo(BigDecimal.ZERO) > 0 && balance.compareTo(penalty) < 0) {
                return HireDriverAcceptDutyEligibilityResponse.builder()
                        .eligible(false)
                        .message("Security deposit balance (₹"
                                + balance.toPlainString()
                                + ") must cover the accepted-but-not-attended penalty (₹"
                                + penalty.toPlainString()
                                + ")")
                        .securityDepositBalance(balance)
                        .securityDepositRequired(required)
                        .topUpDue(topUpDue)
                        .noShowPenaltyAmount(penalty)
                        .build();
            }
            return HireDriverAcceptDutyEligibilityResponse.builder()
                    .eligible(true)
                    .message("OK")
                    .securityDepositBalance(balance)
                    .securityDepositRequired(required)
                    .topUpDue(topUpDue)
                    .noShowPenaltyAmount(penalty)
                    .build();
        }
        TownPlatformClient.DriverHireDutyPolicy policy = townPlatformClient.resolveDriverHireDutyPolicy(townId);
        BigDecimal required = policy.getSecurityDepositAmount() == null
                ? BigDecimal.ZERO
                : policy.getSecurityDepositAmount();
        BigDecimal penalty = policy.getNoShowPenaltyAmount() == null
                ? BigDecimal.ZERO
                : policy.getNoShowPenaltyAmount();
        BigDecimal balance = profile.getSecurityDepositBalance() == null
                ? BigDecimal.ZERO
                : profile.getSecurityDepositBalance();
        BigDecimal topUpDue = depositTopUpDue(profile, townId);
        if (required.compareTo(BigDecimal.ZERO) > 0 && topUpDue.compareTo(BigDecimal.ZERO) > 0) {
            return HireDriverAcceptDutyEligibilityResponse.builder()
                    .eligible(false)
                    .message("Top up your refundable security deposit (₹"
                            + topUpDue.toPlainString()
                            + " due) with subscription before accepting trips")
                    .securityDepositBalance(balance)
                    .securityDepositRequired(required)
                    .topUpDue(topUpDue)
                    .noShowPenaltyAmount(penalty)
                    .build();
        }
        if (penalty.compareTo(BigDecimal.ZERO) > 0 && balance.compareTo(penalty) < 0) {
            return HireDriverAcceptDutyEligibilityResponse.builder()
                    .eligible(false)
                    .message("Security deposit balance (₹"
                            + balance.toPlainString()
                            + ") must cover the no-show penalty (₹"
                            + penalty.toPlainString()
                            + "). Renew subscription to top up deposit")
                    .securityDepositBalance(balance)
                    .securityDepositRequired(required)
                    .topUpDue(topUpDue)
                    .noShowPenaltyAmount(penalty)
                    .build();
        }
        return HireDriverAcceptDutyEligibilityResponse.builder()
                .eligible(true)
                .message("OK")
                .securityDepositBalance(balance)
                .securityDepositRequired(required)
                .topUpDue(topUpDue)
                .noShowPenaltyAmount(penalty)
                .build();
    }

    @Transactional(readOnly = true)
    public List<HireDriverSecurityLedgerItem> listSecurityLedger(UUID userId, int limit) {
        int capped = Math.min(Math.max(limit, 1), 100);
        return ledgerRepository.findByUserIdOrderByCreatedAtDesc(userId, PageRequest.of(0, capped)).stream()
                .map(row -> HireDriverSecurityLedgerItem.builder()
                        .id(row.getId())
                        .entryType(row.getEntryType())
                        .amount(row.getAmount())
                        .balanceAfter(row.getBalanceAfter())
                        .orderId(row.getOrderId())
                        .note(row.getNote())
                        .createdAt(row.getCreatedAt())
                        .build())
                .toList();
    }

    @Transactional
    public BigDecimal debitDepositForRefundPayout(
            HireDriverProfile profile, BigDecimal requestedAmount, UUID settlementId) {
        if (profile == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Driver profile not found");
        }
        if (settlementId == null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Settlement id is required");
        }
        var existing = ledgerRepository.findFirstByOrderIdAndEntryType(settlementId, "REFUND_PAYOUT");
        if (existing.isPresent()) {
            return existing.get().getAmount().negate();
        }
        BigDecimal balance = profile.getSecurityDepositBalance() == null
                ? BigDecimal.ZERO
                : profile.getSecurityDepositBalance();
        BigDecimal cap = requestedAmount == null ? balance : requestedAmount;
        BigDecimal payout = cap.min(balance).setScale(2, RoundingMode.HALF_UP);
        if (payout.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Security deposit balance is zero — nothing to refund");
        }
        BigDecimal next = balance.subtract(payout).setScale(2, RoundingMode.HALF_UP);
        try {
            ledgerRepository.save(HireDriverSecurityLedgerEntry.builder()
                    .userId(profile.getUserId())
                    .profileId(profile.getId())
                    .townId(profile.getTownId())
                    .entryType("REFUND_PAYOUT")
                    .amount(payout.negate())
                    .balanceAfter(next)
                    .orderId(settlementId)
                    .note("Security deposit refunded when leaving driver duty")
                    .createdAt(Instant.now())
                    .build());
        } catch (DataIntegrityViolationException dup) {
            var replay = ledgerRepository.findFirstByOrderIdAndEntryType(settlementId, "REFUND_PAYOUT");
            if (replay.isPresent()) {
                return replay.get().getAmount().negate();
            }
            throw dup;
        }
        profile.setSecurityDepositBalance(next);
        profileRepository.save(profile);
        return payout;
    }

    @Transactional
    public HireDriverNoShowPenaltyResponse applyNoShowPenalty(HireDriverNoShowPenaltyRequest request) {
        HireDriverProfile profile = profileRepository.findByUserId(request.getUserId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Driver profile not found"));
        BigDecimal requested = request.getPenaltyAmount() == null
                ? BigDecimal.ZERO
                : request.getPenaltyAmount().setScale(2, RoundingMode.HALF_UP);
        if (requested.compareTo(BigDecimal.ZERO) <= 0) {
            return HireDriverNoShowPenaltyResponse.builder()
                    .penaltyRequested(requested)
                    .penaltyDeducted(BigDecimal.ZERO)
                    .securityDepositBalance(profile.getSecurityDepositBalance())
                    .build();
        }
        if (request.getOrderId() != null) {
            var existing = ledgerRepository.findFirstByOrderIdAndEntryType(request.getOrderId(), "DEDUCT_NO_SHOW");
            if (existing.isPresent()) {
                BigDecimal balance = profile.getSecurityDepositBalance() == null
                        ? BigDecimal.ZERO
                        : profile.getSecurityDepositBalance();
                BigDecimal prior = existing.get().getAmount().negate();
                return HireDriverNoShowPenaltyResponse.builder()
                        .penaltyRequested(requested)
                        .penaltyDeducted(prior)
                        .securityDepositBalance(balance)
                        .build();
            }
        }
        BigDecimal balance = profile.getSecurityDepositBalance() == null
                ? BigDecimal.ZERO
                : profile.getSecurityDepositBalance();
        BigDecimal deducted = requested.min(balance).setScale(2, RoundingMode.HALF_UP);
        if (deducted.compareTo(BigDecimal.ZERO) > 0) {
            BigDecimal next = balance.subtract(deducted).setScale(2, RoundingMode.HALF_UP);
            String note = "No-show penalty"
                    + (request.getOrderNumber() != null ? " · " + request.getOrderNumber() : "");
            try {
                ledgerRepository.save(HireDriverSecurityLedgerEntry.builder()
                        .userId(profile.getUserId())
                        .profileId(profile.getId())
                        .townId(request.getTownId())
                        .entryType("DEDUCT_NO_SHOW")
                        .amount(deducted.negate())
                        .balanceAfter(next)
                        .orderId(request.getOrderId())
                        .note(note)
                        .createdAt(Instant.now())
                        .build());
            } catch (DataIntegrityViolationException dup) {
                var replay = request.getOrderId() == null
                        ? java.util.Optional.<HireDriverSecurityLedgerEntry>empty()
                        : ledgerRepository.findFirstByOrderIdAndEntryType(request.getOrderId(), "DEDUCT_NO_SHOW");
                profile = profileRepository.findByUserId(request.getUserId()).orElse(profile);
                balance = profile.getSecurityDepositBalance() == null
                        ? BigDecimal.ZERO
                        : profile.getSecurityDepositBalance();
                if (replay.isPresent()) {
                    deducted = replay.get().getAmount().negate();
                } else {
                    deducted = BigDecimal.ZERO;
                }
                return HireDriverNoShowPenaltyResponse.builder()
                        .penaltyRequested(requested)
                        .penaltyDeducted(deducted)
                        .securityDepositBalance(balance)
                        .build();
            }
            profile.setSecurityDepositBalance(next);
            profileRepository.save(profile);
            balance = next;
        }
        return HireDriverNoShowPenaltyResponse.builder()
                .penaltyRequested(requested)
                .penaltyDeducted(deducted)
                .securityDepositBalance(balance)
                .build();
    }

    @Transactional(readOnly = true)
    public SecurityDepositRefundBreakdown summarizeRefundBreakdown(UUID userId, BigDecimal balanceHeld) {
        BigDecimal balance = balanceHeld == null ? BigDecimal.ZERO : balanceHeld.setScale(2, RoundingMode.HALF_UP);
        List<HireDriverSecurityLedgerEntry> rows = ledgerRepository.findByUserIdOrderByCreatedAtDesc(
                userId, PageRequest.of(0, 500));
        BigDecimal grossCollected = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal penaltiesDeducted = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        int penaltyTrips = 0;
        for (HireDriverSecurityLedgerEntry row : rows) {
            if (row == null || row.getEntryType() == null || row.getAmount() == null) {
                continue;
            }
            String type = row.getEntryType();
            if ("DEDUCT_NO_SHOW".equals(type) && row.getAmount().signum() < 0) {
                penaltiesDeducted = penaltiesDeducted.add(row.getAmount().abs());
                penaltyTrips++;
            } else if (("COLLECT_SUBSCRIPTION".equals(type) || "COLLECT_ACCEPT_TOPUP".equals(type))
                    && row.getAmount().signum() > 0) {
                grossCollected = grossCollected.add(row.getAmount());
            }
        }
        penaltiesDeducted = penaltiesDeducted.setScale(2, RoundingMode.HALF_UP);
        grossCollected = grossCollected.setScale(2, RoundingMode.HALF_UP);
        if (grossCollected.compareTo(BigDecimal.ZERO) <= 0 && balance.compareTo(BigDecimal.ZERO) > 0) {
            grossCollected = balance.add(penaltiesDeducted).setScale(2, RoundingMode.HALF_UP);
        }
        BigDecimal net = balance.max(BigDecimal.ZERO);
        return new SecurityDepositRefundBreakdown(grossCollected, penaltiesDeducted, penaltyTrips, net);
    }

    public record SecurityDepositRefundBreakdown(
            BigDecimal grossCollected,
            BigDecimal penaltiesDeducted,
            int penaltyTripCount,
            BigDecimal netRefundable) {}
}