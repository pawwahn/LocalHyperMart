package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.payment.entity.Settlement;
import com.hyperlocalmart.payment.entity.SettlementDirection;
import com.hyperlocalmart.payment.entity.SettlementPayeeType;
import com.hyperlocalmart.payment.repository.SettlementRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SettlementTxnReferenceServiceTest {

    @Mock
    private SettlementRepository settlementRepository;

    @Mock
    private PayeeDisplayNameService payeeDisplayNameService;

    @InjectMocks
    private SettlementTxnReferenceService service;

    @Test
    void blocksAgentUtrReuseOnVendorPayout() {
        UUID agentId = UUID.randomUUID();
        UUID vendorId = UUID.randomUUID();
        Settlement existing = Settlement.builder()
                .id(UUID.randomUUID())
                .payeeType(SettlementPayeeType.AGENT)
                .payeeId(agentId)
                .direction(SettlementDirection.PAYOUT)
                .netAmount(new BigDecimal("40.00"))
                .build();
        when(settlementRepository.findPaidByNormalizedTxnReference(any())).thenReturn(List.of(existing));
        when(payeeDisplayNameService.forSettlement(existing)).thenReturn("Bobby");

        Settlement incoming = Settlement.builder()
                .payeeType(SettlementPayeeType.VENDOR)
                .payeeId(vendorId)
                .direction(SettlementDirection.PAYOUT)
                .build();

        assertThatThrownBy(() -> service.assertOutgoingPayoutTxnRefAllowed(incoming, "98622632323", null))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("Agent and shop");
    }

    @Test
    void allowsSamePayeeTypeAndPayeeIdReuse() {
        UUID vendorId = UUID.randomUUID();
        Settlement existing = Settlement.builder()
                .id(UUID.randomUUID())
                .payeeType(SettlementPayeeType.VENDOR)
                .payeeId(vendorId)
                .direction(SettlementDirection.PAYOUT)
                .build();
        when(settlementRepository.findPaidByNormalizedTxnReference(any())).thenReturn(List.of(existing));

        Settlement incoming = Settlement.builder()
                .payeeType(SettlementPayeeType.VENDOR)
                .payeeId(vendorId)
                .direction(SettlementDirection.PAYOUT)
                .build();

        assertThatCode(() -> service.assertOutgoingPayoutTxnRefAllowed(incoming, "UTR1", null))
                .doesNotThrowAnyException();
    }
}