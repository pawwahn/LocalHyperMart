package com.hyperlocalmart.notification.service;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class PushAppTypeResolverTest {

    @Test
    void driverHireInviteUsesDeliveryApp() {
        assertThat(PushAppTypeResolver.resolve("DRIVER_HIRE_REQUEST")).isEqualTo("DELIVERY");
        assertThat(PushAppTypeResolver.resolve("DRIVER_HIRE_ACCEPTED_OTHER")).isEqualTo("DELIVERY");
    }

    @Test
    void driverHireBuyerEventsUseBuyerApp() {
        assertThat(PushAppTypeResolver.resolve("DRIVER_HIRE_ASSIGNED")).isEqualTo("BUYER");
        assertThat(PushAppTypeResolver.resolve("DRIVER_HIRE_TRIP_OTP")).isEqualTo("BUYER");
    }

    @Test
    void vendorStillVendor() {
        assertThat(PushAppTypeResolver.resolve("VENDOR_ORDER_NEW")).isEqualTo("VENDOR");
    }

    @Test
    void hubOpsUseHubApp() {
        assertThat(PushAppTypeResolver.resolve("VENDOR_SHOP_REJECTED")).isEqualTo("HUB");
        assertThat(PushAppTypeResolver.resolve("HUB_SUB_ORDER_READY")).isEqualTo("HUB");
    }

    @Test
    void buyerLifecycleStaysBuyer() {
        assertThat(PushAppTypeResolver.resolve("ITEM_REMOVED_COD_REDUCED")).isEqualTo("BUYER");
        assertThat(PushAppTypeResolver.resolve("ORDER_AT_HUB")).isEqualTo("BUYER");
    }

    @Test
    void vendorStaffEventsUseVendorApp() {
        assertThat(PushAppTypeResolver.resolve("VENDOR_ORDER_NEW")).isEqualTo("VENDOR");
        assertThat(PushAppTypeResolver.resolve("VENDOR_ORDER_ALERT")).isEqualTo("VENDOR");
    }
}