package com.hyperlocalmart.order.dto.response;

import com.hyperlocalmart.order.entity.PaymentMethod;
import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

@Data
@Builder
public class OrderDeliveryManifestResponse {

    private UUID orderId;
    private String orderNumber;
    private PaymentMethod paymentMethod;
    /** Cash to collect at the door for COD; null when paid online. */
    private BigDecimal collectCashAmount;
    private BigDecimal subtotal;
    /** Units in this bag or full-order manifest. */
    private int totalItemCount;
    /** Full buyer order unit count when this manifest is one shop bag in a multi-shop order; null otherwise. */
    private Integer buyerOrderItemCount;
    private List<DeliveryManifestLineResponse> items;
}
