package com.hyperlocalmart.gateway.security;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

import static org.assertj.core.api.Assertions.assertThat;

class PublicRouteMatcherTest {

    @Test
    void authRegister_isPublic() {
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.POST, "/api/v1/auth/register")).isTrue();
    }

    @Test
    void authPhoneOtpAndLoginVerify_isPublic() {
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.POST, "/api/v1/auth/phone-otp/request")).isTrue();
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.POST, "/api/v1/auth/login/verify-otp")).isTrue();
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.POST, "/api/v1/auth/activate")).isTrue();
    }

    @Test
    void townsList_isPublic() {
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.GET, "/api/v1/towns")).isTrue();
    }

    @Test
    void corsPreflight_isPublic() {
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.OPTIONS, "/api/v1/towns")).isTrue();
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.OPTIONS, "/api/v1/cart")).isTrue();
    }

    @Test
    void platformPublicSettings_isPublic() {
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.GET, "/api/v1/platform/settings/public")).isTrue();
    }

    @Test
    void platformAdminSettings_requiresAuth() {
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.GET, "/api/v1/platform/settings")).isFalse();
    }

    @Test
    void catalogBrowse_isPublic() {
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.GET, "/api/v1/catalog/items")).isTrue();
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.GET, "/api/v1/catalog/home")).isTrue();
    }

    @Test
    void buyerFoodMenu_isPublic() {
        assertThat(PublicRouteMatcher.isPublic(
                HttpMethod.GET,
                "/api/v1/catalog/food/vendors/a1111111-1111-4111-8111-111111111111/menu")).isTrue();
    }

    @Test
    void geoCountries_isPublic() {
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.GET, "/api/v1/geo/countries")).isTrue();
    }

    @Test
    void cartRequiresAuth() {
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.GET, "/api/v1/cart")).isFalse();
    }

    @Test
    void internalPathsAreBlocked() {
        assertThat(PublicRouteMatcher.isInternalBlocked("/api/v1/internal/carts/abc")).isTrue();
    }

    @Test
    void townShopSettings_isPublic() {
        assertThat(PublicRouteMatcher.isPublic(
                HttpMethod.GET, "/api/v1/towns/abc-123/shop-settings")).isTrue();
    }

    @Test
    void townDeliveryFeePreview_isPublic() {
        assertThat(PublicRouteMatcher.isPublic(
                HttpMethod.GET, "/api/v1/towns/abc-123/delivery-fee")).isTrue();
    }

    @Test
    void townAdsPublic_isPublic() {
        assertThat(PublicRouteMatcher.isPublic(
                HttpMethod.GET, "/api/v1/towns/abc-123/ads")).isTrue();
    }

    @Test
    void townAdsEditor_requiresAuth() {
        assertThat(PublicRouteMatcher.isPublic(
                HttpMethod.GET, "/api/v1/towns/abc-123/ads/editor")).isFalse();
    }

    @Test
    void townDetailRequiresAuth() {
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.GET, "/api/v1/towns/abc-123")).isFalse();
    }

    @Test
    void hireDriverRegister_isPublic() {
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.POST, "/api/v1/hire-drivers/register")).isTrue();
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.POST, "/api/v1/hire-drivers/register-otp/request")).isTrue();
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.POST, "/api/v1/hire-drivers/town-requests")).isTrue();
    }

    @Test
    void technicianApply_isPublic() {
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.POST, "/api/v1/service-technicians/apply")).isTrue();
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.POST, "/api/v1/service-technicians/register-otp/request"))
                .isTrue();
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.POST, "/api/v1/service-technicians/register-otp/verify"))
                .isTrue();
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.GET, "/api/v1/service-technicians/me")).isFalse();
    }

    @Test
    void hireDriverMe_requiresAuth() {
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.GET, "/api/v1/hire-drivers/me")).isFalse();
        assertThat(PublicRouteMatcher.isPublic(HttpMethod.POST, "/api/v1/hire-drivers/me/subscription/purchase")).isFalse();
    }
}
