package com.hyperlocalmart.order.service;

import com.hyperlocalmart.order.client.DeliveryClient;
import com.hyperlocalmart.order.client.NotificationClient;
import com.hyperlocalmart.order.client.VendorContactClient;
import com.hyperlocalmart.order.entity.Order;
import com.hyperlocalmart.order.entity.OrderItem;
import com.hyperlocalmart.order.entity.VendorSubOrder;
import com.hyperlocalmart.order.repository.OrderRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class VendorStaffNotificationService {

    private final NotificationClient notificationClient;
    private final VendorContactClient vendorContactClient;
    private final DeliveryClient deliveryClient;
    private final OrderRepository orderRepository;

    public void notifyVendorsAfterOrderPlaced(UUID orderId) {
        if (orderId == null) {
            return;
        }
        orderRepository.findWithSubOrdersById(orderId).ifPresent(this::notifyVendorsForPlacedOrder);
    }

    public void notifyHubSubOrderReady(VendorSubOrder sub, Order order, String shopName) {
        if (sub == null || order == null) {
            return;
        }
        try {
            List<DeliveryClient.HubContact> contacts = deliveryClient.listHubContactsForTown(order.getTownId());
            for (DeliveryClient.HubContact contact : contacts) {
                notificationClient.notifyHubSubOrderReady(
                        order.getTownId(),
                        order.getId(),
                        contact.userId(),
                        contact.phone(),
                        order.getOrderNumber(),
                        sub.getSubOrderNumber(),
                        shopName);
            }
        } catch (RuntimeException ex) {
            log.warn("Hub ready notify failed for sub-order {}: {}", sub.getId(), ex.getMessage());
        }
    }

    public void notifyVendorOrderAlert(VendorSubOrder sub, Order order, String shopName, String message) {
        if (sub == null || order == null) {
            return;
        }
        VendorContactClient.VendorNotifyContact contact = vendorContactClient.findContact(sub.getVendorId());
        if (contact == null || contact.userId() == null) {
            return;
        }
        try {
            notificationClient.notifyVendorOrderAlert(
                    order.getTownId(),
                    order.getId(),
                    contact.userId(),
                    contact.phone(),
                    order.getOrderNumber(),
                    sub.getSubOrderNumber(),
                    shopName,
                    sub.getId(),
                    message);
        } catch (RuntimeException ex) {
            log.warn("Vendor order alert push failed for sub-order {}: {}", sub.getId(), ex.getMessage());
        }
    }

    private void notifyVendorsForPlacedOrder(Order order) {
        if (order.getVendorSubOrders() == null || order.getVendorSubOrders().isEmpty()) {
            return;
        }
        Set<UUID> vendorsNotified = new HashSet<>();
        for (VendorSubOrder sub : order.getVendorSubOrders()) {
            UUID vendorId = sub.getVendorId();
            if (vendorId == null || !vendorsNotified.add(vendorId)) {
                continue;
            }
            VendorContactClient.VendorNotifyContact contact = vendorContactClient.findContact(vendorId);
            if (contact == null || contact.userId() == null) {
                continue;
            }
            String shopName = shopLabel(sub);
            try {
                notificationClient.notifyVendorOrderNew(
                        order.getTownId(),
                        order.getId(),
                        contact.userId(),
                        contact.phone(),
                        order.getOrderNumber(),
                        shopName,
                        sub.getId(),
                        sub.getSubOrderNumber());
            } catch (RuntimeException ex) {
                log.warn("Vendor new-order push failed for vendor {}: {}", vendorId, ex.getMessage());
            }
        }
    }

    static String shopLabel(VendorSubOrder sub) {
        if (sub.getItems() != null && !sub.getItems().isEmpty()) {
            OrderItem first = sub.getItems().getFirst();
            if (first.getShopNameSnapshot() != null && !first.getShopNameSnapshot().isBlank()) {
                return first.getShopNameSnapshot();
            }
        }
        return "your shop";
    }
}