package com.hyperlocalmart.order.service;

import com.hyperlocalmart.order.entity.Order;
import com.hyperlocalmart.order.entity.OrderStatus;
import com.hyperlocalmart.order.entity.VendorSubOrder;
import com.hyperlocalmart.order.entity.VendorSubOrderStatus;
import com.hyperlocalmart.order.repository.OrderRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Shop-agent rider pay counts when the bag is delivered, even if the parent order is still PLACED
 * (other shops on the same multi-vendor order).
 */
@Service
@RequiredArgsConstructor
public class VendorAgentPayEligibilityService {

    private final OrderRepository orderRepository;

    public record TripRef(UUID orderId, UUID vendorSubOrderId, UUID vendorId) {
    }

    @Transactional(readOnly = true)
    public List<TripRef> resolvePayable(Collection<TripRef> trips) {
        if (trips == null || trips.isEmpty()) {
            return List.of();
        }
        Map<UUID, Order> orders = new HashMap<>();
        for (TripRef trip : trips) {
            if (trip.orderId() == null || orders.containsKey(trip.orderId())) {
                continue;
            }
            orderRepository.findWithSubOrdersById(trip.orderId()).ifPresent(o -> orders.put(trip.orderId(), o));
        }
        List<TripRef> payable = new ArrayList<>();
        for (TripRef trip : trips) {
            if (trip.orderId() == null) {
                continue;
            }
            Order order = orders.get(trip.orderId());
            if (order != null && isPayable(order, trip)) {
                payable.add(trip);
            }
        }
        return payable;
    }

    private static boolean isPayable(Order order, TripRef trip) {
        if (order.getStatus() == OrderStatus.CANCELLED) {
            return false;
        }
        if (order.getStatus() == OrderStatus.DELIVERED) {
            return true;
        }
        List<VendorSubOrder> bags = order.getVendorSubOrders() == null ? List.of() : order.getVendorSubOrders();
        if (trip.vendorSubOrderId() != null) {
            return bags.stream()
                    .filter(b -> trip.vendorSubOrderId().equals(b.getId()))
                    .anyMatch(VendorAgentPayEligibilityService::bagDelivered);
        }
        if (trip.vendorId() != null) {
            return bags.stream()
                    .filter(b -> trip.vendorId().equals(b.getVendorId()))
                    .anyMatch(VendorAgentPayEligibilityService::bagDelivered);
        }
        return false;
    }

    private static boolean bagDelivered(VendorSubOrder bag) {
        VendorSubOrderStatus status = bag.getStatus();
        return status == VendorSubOrderStatus.DELIVERED || (status != null && status.isClosed());
    }
}