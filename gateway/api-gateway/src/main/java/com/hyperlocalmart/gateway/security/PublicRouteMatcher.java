package com.hyperlocalmart.gateway.security;

import org.springframework.http.HttpMethod;

public final class PublicRouteMatcher {

    private PublicRouteMatcher() {
    }

    public static boolean isPublic(HttpMethod method, String path) {
        if (method == HttpMethod.OPTIONS) {
            return true;
        }
        if (path.startsWith("/actuator")) {
            return true;
        }
        if (path.startsWith("/api/v1/internal/")) {
            return false;
        }
        if (method == HttpMethod.GET && path.equals("/api/v1/auth/login-config")) {
            return true;
        }
        if (method == HttpMethod.POST && matches(path, "/api/v1/auth/register", "/api/v1/auth/login",
                "/api/v1/auth/login/request-otp", "/api/v1/auth/login/verify-otp", "/api/v1/auth/phone-otp/request",
                "/api/v1/auth/activate", "/api/v1/auth/refresh", "/api/v1/auth/forgot-password",
                "/api/v1/auth/reset-password", "/api/v1/auth/logout")) {
            return true;
        }
        if (method == HttpMethod.POST && (path.equals("/api/v1/hire-drivers/register")
                || path.equals("/api/v1/hire-drivers/register-otp/request")
                || path.equals("/api/v1/hire-drivers/register-otp/verify")
                || path.equals("/api/v1/hire-drivers/town-requests")
                || path.equals("/api/v1/service-technicians/apply")
                || path.equals("/api/v1/service-technicians/register-otp/request")
                || path.equals("/api/v1/service-technicians/register-otp/verify"))) {
            return true;
        }
        if (method == HttpMethod.GET && (path.equals("/api/v1/towns") || path.equals("/api/v1/towns/"))) {
            return true;
        }
        if (method == HttpMethod.GET && path.matches("^/api/v1/towns/[^/]+/delivery-fee$")) {
            return true;
        }
        if (method == HttpMethod.GET && path.matches("^/api/v1/towns/[^/]+/shop-settings$")) {
            return true;
        }
        if (method == HttpMethod.GET && path.matches("^/api/v1/towns/[^/]+/ads$")) {
            return true;
        }
        if (method == HttpMethod.GET && path.equals("/api/v1/platform/settings/public")) {
            return true;
        }
        if (method == HttpMethod.GET && path.equals("/api/v1/geo/countries")) {
            return true;
        }
        if (method == HttpMethod.GET && path.equals("/api/v1/catalog/items")) {
            return true;
        }
        if (method == HttpMethod.GET && path.equals("/api/v1/catalog/home")) {
            return true;
        }
        if (method == HttpMethod.GET && (path.equals("/api/v1/catalog/categories")
                || path.equals("/api/v1/catalog/master-items")
                || path.equals("/api/v1/catalog/units")
                || path.equals("/api/v1/catalog/recipes"))) {
            return true;
        }
        if (method == HttpMethod.GET && path.matches("^/api/v1/catalog/recipes/[0-9a-fA-F-]{36}$")) {
            return true;
        }
        if (method == HttpMethod.GET && path.matches("^/api/v1/catalog/food/vendors/[0-9a-fA-F-]{36}/menu$")) {
            return true;
        }
        if (method == HttpMethod.POST && path.startsWith("/api/v1/payments/webhooks/")) {
            return true;
        }
        if (method == HttpMethod.GET && path.startsWith("/api/v1/media/") && path.endsWith("/content")) {
            return true;
        }
        return false;
    }

    public static boolean isInternalBlocked(String path) {
        return path.startsWith("/api/v1/internal/");
    }

    private static boolean matches(String path, String... prefixes) {
        for (String prefix : prefixes) {
            if (path.equals(prefix) || path.startsWith(prefix + "/")) {
                return true;
            }
        }
        return false;
    }
}
