package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.payment.dto.response.SettlementTxnReferenceUseResponse;
import com.hyperlocalmart.payment.entity.Settlement;
import com.hyperlocalmart.payment.entity.SettlementDirection;
import com.hyperlocalmart.payment.entity.SettlementPayeeType;
import com.hyperlocalmart.payment.repository.SettlementRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class SettlementTxnReferenceService {

    private final SettlementRepository settlementRepository;
    private final PayeeDisplayNameService payeeDisplayNameService;

    @Transactional(readOnly = true)
    public SettlementTxnReferenceUseResponse uses(String reference, UUID excludeSettlementId) {
        String norm = normalize(reference);
        if (norm.isEmpty()) {
            return SettlementTxnReferenceUseResponse.builder()
                    .reference(reference)
                    .useCount(0)
                    .build();
        }
        List<Settlement> rows = settlementRepository.findPaidByNormalizedTxnReference(norm);
        List<SettlementTxnReferenceUseResponse.Use> uses = rows.stream()
                .filter(s -> excludeSettlementId == null || !excludeSettlementId.equals(s.getId()))
                .map(s -> SettlementTxnReferenceUseResponse.Use.builder()
                        .settlementId(s.getId())
                        .payeeType(s.getPayeeType() == null ? null : s.getPayeeType().name())
                        .payeeId(s.getPayeeId())
                        .payeeName(payeeDisplayNameService.forSettlement(s))
                        .direction(s.getDirection() == null ? null : s.getDirection().name())
                        .netAmount(s.getNetAmount())
                        .paidAt(s.getPaidAt())
                        .payoutScopeHint(payoutScopeHint(s))
                        .build())
                .toList();
        return SettlementTxnReferenceUseResponse.builder()
                .reference(reference)
                .useCount(uses.size())
                .uses(uses)
                .build();
    }

    /**
     * One bank/UPI transfer should not be booked as both agent and shop payouts, or to two different payees.
     * Reusing a UTR on the same payee (two settlements) remains allowed for intentional split booking.
     */
    @Transactional(readOnly = true)
    public void assertOutgoingPayoutTxnRefAllowed(
            Settlement settlement, String reference, UUID excludeSettlementId) {
        if (settlement == null || settlement.getDirection() == SettlementDirection.COLLECTION) {
            return;
        }
        SettlementPayeeType incomingType = settlement.getPayeeType();
        UUID incomingPayee = settlement.getPayeeId();
        if (incomingType == null || incomingPayee == null) {
            return;
        }
        String norm = normalize(reference);
        if (norm.isEmpty()) {
            return;
        }
        String displayRef = reference == null ? "" : reference.trim();
        for (Settlement existing : settlementRepository.findPaidByNormalizedTxnReference(norm)) {
            if (existing.getDirection() == SettlementDirection.COLLECTION) {
                continue;
            }
            if (excludeSettlementId != null && excludeSettlementId.equals(existing.getId())) {
                continue;
            }
            if (settlement.getId() != null && settlement.getId().equals(existing.getId())) {
                continue;
            }
            SettlementPayeeType existingType = existing.getPayeeType();
            UUID existingPayee = existing.getPayeeId();
            if (existingType == null || existingPayee == null) {
                continue;
            }
            if (agentShopCrossLeg(incomingType, existingType)) {
                String who = payeeDisplayNameService.forSettlement(existing);
                throw new BusinessException(
                        ErrorCode.CONFLICT,
                        "Txn ref "
                                + displayRef
                                + " is already on a "
                                + legLabel(existingType)
                                + " payout to "
                                + who
                                + ". Agent and shop payouts must use separate UTRs — reusing makes shops see money they did not receive.");
            }
            if (incomingType == existingType && !incomingPayee.equals(existingPayee)) {
                throw new BusinessException(
                        ErrorCode.CONFLICT,
                        "Txn ref "
                                + displayRef
                                + " is already used for a different "
                                + legLabel(existingType)
                                + " ("
                                + payeeDisplayNameService.forSettlement(existing)
                                + "). Use one UTR per recipient.");
            }
        }
    }

    private static boolean agentShopCrossLeg(SettlementPayeeType a, SettlementPayeeType b) {
        return (a == SettlementPayeeType.AGENT && b == SettlementPayeeType.VENDOR)
                || (a == SettlementPayeeType.VENDOR && b == SettlementPayeeType.AGENT);
    }

    private static String legLabel(SettlementPayeeType type) {
        if (type == SettlementPayeeType.AGENT) {
            return "delivery agent";
        }
        if (type == SettlementPayeeType.VENDOR) {
            return "shop";
        }
        if (type == SettlementPayeeType.HUB) {
            return "hub";
        }
        return type == null ? "payee" : type.name().toLowerCase(Locale.ROOT);
    }

    static String normalize(String reference) {
        if (reference == null) {
            return "";
        }
        return reference.trim().toUpperCase(Locale.ROOT);
    }

    private static String payoutScopeHint(Settlement settlement) {
        if (settlement.getLineItems() == null || settlement.getLineItems().isEmpty()) {
            return "SETTLEMENT";
        }
        boolean riderOnly = settlement.getLineItems().stream()
                .allMatch(li -> "VENDOR_AGENT_RIDER".equalsIgnoreCase(li.getLineType()));
        boolean hasRider = settlement.getLineItems().stream()
                .anyMatch(li -> "VENDOR_AGENT_RIDER".equalsIgnoreCase(li.getLineType()));
        boolean hasGoods = settlement.getLineItems().stream()
                .anyMatch(li -> "ORDER".equalsIgnoreCase(li.getLineType()));
        if (riderOnly) {
            return "DELIVERY_PARTNER";
        }
        if (hasRider && hasGoods) {
            return "MIXED";
        }
        return "GOODS_OR_OTHER";
    }
}