package com.hyperlocalmart.order.service;

import com.hyperlocalmart.order.client.DeliveryClient;
import com.hyperlocalmart.order.entity.Order;
import com.hyperlocalmart.order.entity.VendorSubOrder;
import com.hyperlocalmart.order.entity.VendorSubOrderStatus;
import com.hyperlocalmart.order.repository.VendorSubOrderRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ShopRiderBagDeliveredAtService {

    private final DeliveryClient deliveryClient;
    private final VendorSubOrderRepository vendorSubOrderRepository;

    /** Backfills assignment and delivery instants from delivery-service for pay rate and calendar. */
    public void ensurePayTimestamps(Collection<VendorSubOrder> bags) {
        if (bags == null || bags.isEmpty()) {
            return;
        }
        List<VendorSubOrder> vendorAgentBags = bags.stream()
                .filter(bag -> bag != null && ShopRiderPaySnapshotService.usesVendorAgentDelivery(bag))
                .toList();
        if (vendorAgentBags.isEmpty()) {
            return;
        }

        List<VendorSubOrder> needsLookup = new ArrayList<>();
        for (VendorSubOrder bag : vendorAgentBags) {
            boolean needsAssigned = bag.getVendorAgentAssignedAt() == null;
            boolean needsDelivered = bag.getStatus() == VendorSubOrderStatus.DELIVERED && bag.getBagDeliveredAt() == null;
            if (needsAssigned || needsDelivered) {
                needsLookup.add(bag);
            }
        }
        if (needsLookup.isEmpty()) {
            return;
        }

        List<UUID> subOrderIds = needsLookup.stream().map(VendorSubOrder::getId).distinct().toList();
        Map<UUID, Instant> assignedAt = new HashMap<>();
        Map<UUID, Instant> completedAt = new HashMap<>();
        for (DeliveryClient.VendorDirectBagTiming row : deliveryClient.resolveVendorDirectTimings(subOrderIds)) {
            if (row.vendorSubOrderId() == null) {
                continue;
            }
            if (row.assignedAt() != null) {
                assignedAt.put(row.vendorSubOrderId(), row.assignedAt());
            }
            if (row.completedAt() != null) {
                completedAt.put(row.vendorSubOrderId(), row.completedAt());
            }
        }

        List<VendorSubOrder> toSave = new ArrayList<>();
        for (VendorSubOrder bag : needsLookup) {
            boolean changed = false;
            if (bag.getVendorAgentAssignedAt() == null) {
                Instant at = assignedAt.get(bag.getId());
                if (at != null) {
                    bag.setVendorAgentAssignedAt(at);
                    changed = true;
                }
            }
            if (bag.getStatus() == VendorSubOrderStatus.DELIVERED && bag.getBagDeliveredAt() == null) {
                Instant at = completedAt.get(bag.getId());
                if (at == null) {
                    at = legacyDeliveredInstant(bag);
                }
                if (at != null) {
                    bag.setBagDeliveredAt(at);
                    changed = true;
                }
            }
            if (changed) {
                toSave.add(bag);
            }
        }
        if (!toSave.isEmpty()) {
            vendorSubOrderRepository.saveAll(toSave);
        }
    }

    private static Instant legacyDeliveredInstant(VendorSubOrder bag) {
        Order order = bag.getOrder();
        if (order != null && order.getDeliveredAt() != null) {
            return order.getDeliveredAt();
        }
        return null;
    }
}