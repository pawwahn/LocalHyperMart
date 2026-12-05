package com.hyperlocalmart.order.service;

import com.hyperlocalmart.order.client.TownClient;
import com.hyperlocalmart.order.entity.VendorSubOrder;
import com.hyperlocalmart.order.entity.VendorSubOrderStatus;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;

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
        TownClient.VendorAgentDeliverySettings settings =
                townClient.getVendorAgentDeliverySettings(order.getTownId());
        if (settings == null || !settings.enabled()) {
            return;
        }
        bag.setShopRiderPayAmount(money(settings.vendorAgentPayoutAmount()));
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

    private static boolean usesVendorAgentDelivery(VendorSubOrder bag) {
        if (bag.getVendorAgentDeliveryAt() != null) {
            return true;
        }
        if (bag.getStatus() == VendorSubOrderStatus.DELIVERY_BY_VENDOR_AGENT) {
            return true;
        }
        var order = bag.getOrder();
        return order != null && order.isVendorAgentDelivery() && !bag.getStatus().isClosed();
    }

    private static BigDecimal money(BigDecimal value) {
        if (value == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return value.max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }
}