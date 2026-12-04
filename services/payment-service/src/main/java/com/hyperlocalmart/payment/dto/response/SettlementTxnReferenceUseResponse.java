package com.hyperlocalmart.payment.dto.response;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Data
@Builder
public class SettlementTxnReferenceUseResponse {

    private String reference;
    private int useCount;

    @Builder.Default
    private List<Use> uses = new ArrayList<>();

    @Data
    @Builder
    public static class Use {
        private UUID settlementId;
        private String payeeType;
        private String payeeName;
        private UUID payeeId;
        private String direction;
        private BigDecimal netAmount;
        private Instant paidAt;
        private String payoutScopeHint;
    }
}