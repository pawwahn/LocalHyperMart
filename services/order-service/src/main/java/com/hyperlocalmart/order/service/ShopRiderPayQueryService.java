package com.hyperlocalmart.order.service;

import com.hyperlocalmart.order.entity.VendorSubOrder;
import com.hyperlocalmart.order.repository.VendorSubOrderRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ShopRiderPayQueryService {

    private final VendorSubOrderRepository vendorSubOrderRepository;
    private final ShopRiderPaySnapshotService shopRiderPaySnapshotService;

    @Transactional
    public Map<UUID, BigDecimal> amountByOrderForVendor(UUID vendorId, Collection<UUID> orderIds) {
        if (vendorId == null || orderIds == null || orderIds.isEmpty()) {
            return Map.of();
        }
        List<VendorSubOrder> bags = vendorSubOrderRepository.findByVendorIdAndOrderIdIn(vendorId, orderIds);
        Map<UUID, BigDecimal> out = new HashMap<>();
        for (VendorSubOrder bag : bags) {
            if (bag.getOrder() == null) {
                continue;
            }
            UUID orderId = bag.getOrder().getId();
            if (!orderIds.contains(orderId)) {
                continue;
            }
            BigDecimal amount = lockAndResolveAmount(bag);
            out.putIfAbsent(orderId, amount);
        }
        return out;
    }

    @Transactional
    public Map<UUID, ShopRiderEconomics> economicsByOrderForVendor(UUID vendorId, Collection<UUID> orderIds) {
        if (vendorId == null || orderIds == null || orderIds.isEmpty()) {
            return Map.of();
        }
        List<VendorSubOrder> bags = vendorSubOrderRepository.findByVendorIdAndOrderIdIn(vendorId, orderIds);
        Map<UUID, ShopRiderEconomics> out = new HashMap<>();
        for (VendorSubOrder bag : bags) {
            if (bag.getOrder() == null) {
                continue;
            }
            UUID orderId = bag.getOrder().getId();
            if (!orderIds.contains(orderId) || out.containsKey(orderId)) {
                continue;
            }
            BigDecimal rider = lockAndResolveAmount(bag);
            BigDecimal buyerDelivery = OrderBuyerFeeShare.deliveryFee(bag);
            out.put(orderId, new ShopRiderEconomics(rider, buyerDelivery));
        }
        return out;
    }

    /** Resolves historical rate at delivery time and persists snapshot when missing. */
    private BigDecimal lockAndResolveAmount(VendorSubOrder bag) {
        if (bag.getShopRiderPayAmount() == null && ShopRiderPaySnapshotService.usesVendorAgentDelivery(bag)) {
            shopRiderPaySnapshotService.snapshotForBag(bag);
            vendorSubOrderRepository.save(bag);
        }
        return shopRiderPaySnapshotService.resolveAmountForBag(bag);
    }

    public record ShopRiderEconomics(BigDecimal riderPay, BigDecimal buyerDeliveryFee) {
    }
}