package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.payment.entity.Settlement;
import com.hyperlocalmart.payment.entity.SettlementLineItem;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class PlatformFinanceLedgerSettlementKindTest {

    @Test
    void riderOnlySettlement_isDeliveryPartnerPassThrough() {
        Settlement s = Settlement.builder().build();
        s.getLineItems().add(line("VENDOR_AGENT_RIDER"));
        s.getLineItems().add(line("VENDOR_AGENT_RIDER"));
        assertThat(PlatformFinanceLedgerService.isDeliveryPartnerPassThroughSettlement(s)).isTrue();
    }

    @Test
    void goodsSettlement_isNotDeliveryPartnerPassThrough() {
        Settlement s = Settlement.builder().build();
        s.getLineItems().add(line("ORDER"));
        assertThat(PlatformFinanceLedgerService.isDeliveryPartnerPassThroughSettlement(s)).isFalse();
    }

    @Test
    void mixedSettlement_isNotDeliveryPartnerPassThrough() {
        Settlement s = Settlement.builder().build();
        s.getLineItems().add(line("ORDER"));
        s.getLineItems().add(line("VENDOR_AGENT_RIDER"));
        assertThat(PlatformFinanceLedgerService.isDeliveryPartnerPassThroughSettlement(s)).isFalse();
    }

    private static SettlementLineItem line(String type) {
        return SettlementLineItem.builder().lineType(type).build();
    }
}