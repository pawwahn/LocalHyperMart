package com.hyperlocalmart.order.service;

import com.hyperlocalmart.order.client.TownClient;
import com.hyperlocalmart.order.entity.Order;
import com.hyperlocalmart.order.entity.VendorSubOrder;
import com.hyperlocalmart.order.entity.VendorSubOrderStatus;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;

@Service
@RequiredArgsConstructor
public class ShopRiderPaySnapshotService {

    private final TownClient townClient;

    public void snapshotForBag(VendorSubOrder bag) {
        if (bag == null || bag.getOrder() == null) {
            return;
        }
        if (bag.getShopRiderPayAmount() != null) {
            return;
        }
        if (!usesVendorAgentDelivery(bag)) {
            return;
        }
        var order = bag.getOrder();
        if (order.getTownId() == null) {
            return;
        }
        Instant at = rateInstantForBag(bag);
        TownClient.VendorAgentDeliverySettings settings =
                townClient.getVendorAgentDeliverySettings(order.getTownId(), at);
        if (settings == null || !settings.enabled()) {
            return;
        }
        bag.setShopRiderPayAmount(money(settings.vendorAgentPayoutAmount()));
    }

    /** Locks pay to the town rate when the shop rider is assigned (immutable after first assign). */
    public void lockRateAtAssignment(VendorSubOrder bag, Instant assignedAt) {
        if (bag == null || assignedAt == null || bag.getOrder() == null) {
            return;
        }
        if (bag.getVendorAgentAssignedAt() == null) {
            bag.setVendorAgentAssignedAt(assignedAt);
        }
        snapshotForBag(bag);
    }

    /** Rider pay uses the town rate when the bag was assigned to the rider, not delivery or today's rate. */
    public BigDecimal resolveAmountForBag(VendorSubOrder bag) {
        if (bag == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        if (!usesVendorAgentDelivery(bag)) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        Order order = bag.getOrder();
        if (order == null || order.getTownId() == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        Instant at = rateInstantForBag(bag);
        TownClient.VendorAgentDeliverySettings settings =
                townClient.getVendorAgentDeliverySettings(order.getTownId(), at);
        if (settings != null && settings.enabled() && settings.vendorAgentPayoutAmount() != null) {
            return money(settings.vendorAgentPayoutAmount());
        }
        return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
    }

    public static BigDecimal resolveAmount(VendorSubOrder bag, TownClient.VendorAgentDeliverySettings settings) {
        if (bag == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        if (bag.getShopRiderPayAmount() != null) {
            return money(bag.getShopRiderPayAmount());
        }
        if (!usesVendorAgentDelivery(bag)) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        if (settings != null && settings.enabled() && settings.vendorAgentPayoutAmount() != null) {
            return money(settings.vendorAgentPayoutAmount());
        }
        return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
    }

    static Instant rateInstantForBag(VendorSubOrder bag) {
        if (bag.getVendorAgentAssignedAt() != null) {
            return bag.getVendorAgentAssignedAt();
        }
        return Instant.now();
    }

    static boolean usesVendorAgentDelivery(VendorSubOrder bag) {
        if (bag.getVendorAgentDeliveryAt() != null) {
            return true;
        }
        if (bag.getStatus() == VendorSubOrderStatus.DELIVERY_BY_VENDOR_AGENT) {
            return true;
        }
        if (bag.getStatus() == VendorSubOrderStatus.DELIVERED) {
            Order order = bag.getOrder();
            return order != null && order.isVendorAgentDelivery();
        }
        Order order = bag.getOrder();
        return order != null && order.isVendorAgentDelivery() && !bag.getStatus().isClosed();
    }

    private static BigDecimal money(BigDecimal value) {
        if (value == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return value.max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }
}