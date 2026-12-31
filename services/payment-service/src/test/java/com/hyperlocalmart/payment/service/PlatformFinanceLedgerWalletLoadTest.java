package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.payment.entity.Payment;
import com.hyperlocalmart.payment.repository.BuyerWalletLoadRequestRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PlatformFinanceLedgerWalletLoadTest {

    @Mock
    private BuyerWalletLoadRequestRepository buyerWalletLoadRequestRepository;

    @InjectMocks
    private PlatformFinanceLedgerService platformFinanceLedgerService;

    @Test
    void detectsWalletLoadByOrderNumberPrefix() {
        Payment payment = Payment.builder()
                .orderNumber("WL12AB34CD")
                .build();
        assertThat(platformFinanceLedgerService.isBuyerWalletLoadPayment(payment)).isTrue();
    }

    @Test
    void detectsWalletLoadByIdempotencyKey() {
        Payment payment = Payment.builder().idempotencyKey("wallet-load-abc").build();
        assertThat(platformFinanceLedgerService.isBuyerWalletLoadPayment(payment)).isTrue();
    }

    @Test
    void detectsWalletLoadByLoadRequestId() {
        UUID loadId = UUID.randomUUID();
        Payment payment = Payment.builder().orderId(loadId).build();
        when(buyerWalletLoadRequestRepository.existsById(loadId)).thenReturn(true);
        assertThat(platformFinanceLedgerService.isBuyerWalletLoadPayment(payment)).isTrue();
    }

    @Test
    void rejectsRegularGroceryPayment() {
        Payment payment = Payment.builder()
                .orderNumber("KO/ADD-12345")
                .idempotencyKey("checkout-xyz")
                .build();
        assertThat(platformFinanceLedgerService.isBuyerWalletLoadPayment(payment)).isFalse();
    }
}