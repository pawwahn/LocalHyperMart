package com.hyperlocalmart.order.service;

import com.hyperlocalmart.order.client.TownClient;
import com.hyperlocalmart.order.entity.VendorSubOrder;
import com.hyperlocalmart.order.repository.VendorSubOrderRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ShopRiderPayQueryService {

    private final VendorSubOrderRepository vendorSubOrderRepository;
    private final TownClient townClient;

    @Transactional(readOnly = true)
    public Map<UUID, BigDecimal> amountByOrderForVendor(UUID vendorId, Collection<UUID> orderIds) {
        if (vendorId == null || orderIds == null || orderIds.isEmpty()) {
            return Map.of();
        }
        List<VendorSubOrder> bags = vendorSubOrderRepository.findByVendorIdAndOrderIdIn(vendorId, orderIds);
        Map<UUID, TownClient.VendorAgentDeliverySettings> townCfg = new LinkedHashMap<>();
        Map<UUID, BigDecimal> out = new HashMap<>();
        for (VendorSubOrder bag : bags) {
            if (bag.getOrder() == null) {
                continue;
            }
            UUID orderId = bag.getOrder().getId();
            if (!orderIds.contains(orderId)) {
                continue;
            }
            UUID townId = bag.getOrder().getTownId();
            TownClient.VendorAgentDeliverySettings cfg = townId == null
                    ? null
                    : townCfg.computeIfAbsent(townId, id -> townClient.getVendorAgentDeliverySettings(id));
            out.putIfAbsent(orderId, ShopRiderPaySnapshotService.resolveAmount(bag, cfg));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public Map<UUID, ShopRiderEconomics> economicsByOrderForVendor(UUID vendorId, Collection<UUID> orderIds) {
        if (vendorId == null || orderIds == null || orderIds.isEmpty()) {
            return Map.of();
        }
        List<VendorSubOrder> bags = vendorSubOrderRepository.findByVendorIdAndOrderIdIn(vendorId, orderIds);
        Map<UUID, TownClient.VendorAgentDeliverySettings> townCfg = new LinkedHashMap<>();
        Map<UUID, ShopRiderEconomics> out = new HashMap<>();
        for (VendorSubOrder bag : bags) {
            if (bag.getOrder() == null) {
                continue;
            }
            UUID orderId = bag.getOrder().getId();
            if (!orderIds.contains(orderId) || out.containsKey(orderId)) {
                continue;
            }
            UUID townId = bag.getOrder().getTownId();
            TownClient.VendorAgentDeliverySettings cfg = townId == null
                    ? null
                    : townCfg.computeIfAbsent(townId, id -> townClient.getVendorAgentDeliverySettings(id));
            BigDecimal rider = ShopRiderPaySnapshotService.resolveAmount(bag, cfg);
            BigDecimal buyerDelivery = OrderBuyerFeeShare.deliveryFee(bag);
            out.put(orderId, new ShopRiderEconomics(rider, buyerDelivery));
        }
        return out;
    }

    public record ShopRiderEconomics(BigDecimal riderPay, BigDecimal buyerDeliveryFee) {
    }
}