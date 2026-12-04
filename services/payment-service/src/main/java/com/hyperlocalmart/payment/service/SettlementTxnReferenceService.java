package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.payment.dto.response.SettlementTxnReferenceUseResponse;
import com.hyperlocalmart.payment.entity.Settlement;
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