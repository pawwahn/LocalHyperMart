package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianNoShowPenaltyRequest;
import com.hyperlocalmart.user.dto.request.ServiceTechnicianSecurityDepositCollectRequest;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianNoShowPenaltyResponse;
import com.hyperlocalmart.user.dto.response.ServiceTechnicianSecurityLedgerItem;
import com.hyperlocalmart.user.entity.ServiceTechnicianProfile;
import com.hyperlocalmart.user.entity.ServiceTechnicianSecurityLedgerEntry;
import com.hyperlocalmart.user.repository.ServiceTechnicianProfileRepository;
import com.hyperlocalmart.user.repository.ServiceTechnicianSecurityLedgerRepository;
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
public class ServiceTechnicianSecurityService {

    private final ServiceTechnicianProfileRepository profileRepository;
    private final ServiceTechnicianSecurityLedgerRepository ledgerRepository;

    @Transactional
    public void creditDepositFromJoining(ServiceTechnicianSecurityDepositCollectRequest request) {
        if (request == null || request.getUserId() == null) {
            return;
        }
        BigDecimal amount = request.getAmount() == null ? BigDecimal.ZERO : request.getAmount();
        if (amount.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        ServiceTechnicianProfile profile = profileRepository.findByUserId(request.getUserId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Service technician profile not found"));
        String note = request.getNote() == null || request.getNote().isBlank()
                ? "Refundable security deposit on joining"
                : request.getNote().trim();
        creditDeposit(profile, amount, request.getReferenceId(), "COLLECT_JOINING", note);
    }

    private void creditDeposit(
            ServiceTechnicianProfile profile, BigDecimal amount, UUID referenceId, String entryType, String note) {
        BigDecimal base = profile.getSecurityDepositBalance() == null
                ? BigDecimal.ZERO
                : profile.getSecurityDepositBalance();
        BigDecimal next = base.add(amount).setScale(2, RoundingMode.HALF_UP);
        profile.setSecurityDepositBalance(next);
        profileRepository.save(profile);
        ledgerRepository.save(ServiceTechnicianSecurityLedgerEntry.builder()
                .userId(profile.getUserId())
                .profileId(profile.getId())
                .townId(profile.getTownId())
                .entryType(entryType)
                .amount(amount.setScale(2, RoundingMode.HALF_UP))
                .balanceAfter(next)
                .orderId(referenceId)
                .note(note)
                .createdAt(Instant.now())
                .build());
    }

    @Transactional(readOnly = true)
    public List<ServiceTechnicianSecurityLedgerItem> listSecurityLedger(UUID userId, int limit) {
        int capped = Math.min(Math.max(limit, 1), 100);
        return ledgerRepository.findByUserIdOrderByCreatedAtDesc(userId, PageRequest.of(0, capped)).stream()
                .map(row -> ServiceTechnicianSecurityLedgerItem.builder()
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
            ServiceTechnicianProfile profile, BigDecimal requestedAmount, UUID settlementId) {
        if (profile == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "Service technician profile not found");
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
            ledgerRepository.save(ServiceTechnicianSecurityLedgerEntry.builder()
                    .userId(profile.getUserId())
                    .profileId(profile.getId())
                    .townId(profile.getTownId())
                    .entryType("REFUND_PAYOUT")
                    .amount(payout.negate())
                    .balanceAfter(next)
                    .orderId(settlementId)
                    .note("Security deposit refunded when leaving technician duty")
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
    public ServiceTechnicianNoShowPenaltyResponse applyNoShowPenalty(ServiceTechnicianNoShowPenaltyRequest request) {
        ServiceTechnicianProfile profile = profileRepository.findByUserId(request.getUserId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "Service technician profile not found"));
        BigDecimal requested = request.getPenaltyAmount() == null
                ? BigDecimal.ZERO
                : request.getPenaltyAmount().setScale(2, RoundingMode.HALF_UP);
        if (requested.compareTo(BigDecimal.ZERO) <= 0) {
            return ServiceTechnicianNoShowPenaltyResponse.builder()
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
                return ServiceTechnicianNoShowPenaltyResponse.builder()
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
            String note = "Accepted but not attended penalty"
                    + (request.getOrderNumber() != null ? " · " + request.getOrderNumber() : "");
            try {
                ledgerRepository.save(ServiceTechnicianSecurityLedgerEntry.builder()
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
                        ? java.util.Optional.<ServiceTechnicianSecurityLedgerEntry>empty()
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
                return ServiceTechnicianNoShowPenaltyResponse.builder()
                        .penaltyRequested(requested)
                        .penaltyDeducted(deducted)
                        .securityDepositBalance(balance)
                        .build();
            }
            profile.setSecurityDepositBalance(next);
            profileRepository.save(profile);
            balance = next;
        }
        return ServiceTechnicianNoShowPenaltyResponse.builder()
                .penaltyRequested(requested)
                .penaltyDeducted(deducted)
                .securityDepositBalance(balance)
                .build();
    }

    @Transactional(readOnly = true)
    public SecurityDepositRefundBreakdown summarizeRefundBreakdown(UUID userId, BigDecimal balanceHeld) {
        BigDecimal balance = balanceHeld == null ? BigDecimal.ZERO : balanceHeld.setScale(2, RoundingMode.HALF_UP);
        List<ServiceTechnicianSecurityLedgerEntry> rows = ledgerRepository.findByUserIdOrderByCreatedAtDesc(
                userId, PageRequest.of(0, 500));
        BigDecimal grossCollected = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal penaltiesDeducted = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        int penaltyTrips = 0;
        for (ServiceTechnicianSecurityLedgerEntry row : rows) {
            if (row == null || row.getEntryType() == null || row.getAmount() == null) {
                continue;
            }
            String type = row.getEntryType();
            if ("DEDUCT_NO_SHOW".equals(type) && row.getAmount().signum() < 0) {
                penaltiesDeducted = penaltiesDeducted.add(row.getAmount().abs());
                penaltyTrips++;
            } else if ("COLLECT_JOINING".equals(type) && row.getAmount().signum() > 0) {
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