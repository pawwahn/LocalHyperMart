package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.payment.dto.response.SettlementResponse;
import com.hyperlocalmart.payment.entity.*;
import com.hyperlocalmart.payment.repository.CodAgentHandoverLineRepository;
import com.hyperlocalmart.payment.repository.CodCloseDayLineItemRepository;
import com.hyperlocalmart.payment.repository.SettlementLineItemRepository;
import com.hyperlocalmart.payment.repository.SettlementRepository;
import com.hyperlocalmart.payment.repository.VendorSettlementAdjustmentRepository;
import com.hyperlocalmart.payment.client.DeliveryClient;
import com.hyperlocalmart.payment.client.OrderClient;
import com.hyperlocalmart.payment.client.TownClient;
import com.hyperlocalmart.payment.client.VendorClient;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PaidDriverTripFeeBillsTest {

    @Mock private SettlementRepository settlementRepository;
    @Mock private SettlementLineItemRepository settlementLineItemRepository;
    @Mock private CodCloseDayLineItemRepository codCloseDayLineItemRepository;
    @Mock private CodAgentHandoverLineRepository codAgentHandoverLineRepository;
    @Mock private VendorSettlementAdjustmentRepository vendorSettlementAdjustmentRepository;
    @Mock private OrderClient orderClient;
    @Mock private DeliveryClient deliveryClient;
    @Mock private VendorClient vendorClient;
    @Mock private TownClient townClient;
    @Mock private ServiceInvoiceNumberService serviceInvoiceNumberService;
    @Mock private HubCodCustodyService hubCodCustodyService;
    @Mock private PayeeDisplayNameService payeeDisplayNameService;

    @InjectMocks
    private SettlementService settlementService;

    @Test
    void paidDriverTripFeeBillsMapsDriverCollection() {
        UUID driverUserId = UUID.fromString("51d697b1-cbf0-4757-ae92-58ef110276a1");
        Settlement bill = Settlement.builder()
                .id(UUID.randomUUID())
                .townId(UUID.randomUUID())
                .payeeType(SettlementPayeeType.HIRE_DRIVER)
                .direction(SettlementDirection.COLLECTION)
                .payeeId(driverUserId)
                .payeeName("PAVAN KUMAR KOTA")
                .periodStart(LocalDate.of(2026, 11, 27))
                .periodEnd(LocalDate.of(2026, 11, 28))
                .grossAmount(BigDecimal.ZERO)
                .commissionAmount(new BigDecimal("50.00"))
                .netAmount(new BigDecimal("50.00"))
                .status(SettlementStatus.PAID)
                .build();
        SettlementLineItem line = SettlementLineItem.builder()
                .lineType("DRIVER_HIRE_TRIP_FEE")
                .amount(new BigDecimal("25.00"))
                .description("Trip HD2711260001")
                .build();
        bill.setLineItems(List.of(line));
        when(settlementRepository.findPaidDriverTripFeeBills(driverUserId)).thenReturn(List.of(bill));
        when(payeeDisplayNameService.forSettlement(any())).thenReturn("PAVAN KUMAR KOTA");

        List<SettlementResponse> items = settlementService.paidDriverTripFeeBills(driverUserId);

        assertThat(items).hasSize(1);
        assertThat(items.getFirst().getPayeeType()).isEqualTo(SettlementPayeeType.HIRE_DRIVER);
        assertThat(items.getFirst().getLines()).hasSize(1);
    }
}