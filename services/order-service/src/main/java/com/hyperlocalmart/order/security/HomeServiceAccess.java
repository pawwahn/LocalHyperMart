package com.hyperlocalmart.order.security;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;

import java.util.List;

public final class HomeServiceAccess {

    private HomeServiceAccess() {}

    public static void requireBuyer(AuthUserPrincipal principal) {
        requireAuthenticated(principal);
    }

    public static void requireTechnician(AuthUserPrincipal principal) {
        requireAuthenticated(principal);
        if (!hasRole(principal, "SERVICE_TECHNICIAN")) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Service technician account required");
        }
    }

    public static void requireHubOrSuper(AuthUserPrincipal principal) {
        requireAuthenticated(principal);
        if (!hasRole(principal, "HUB_ADMIN")
                && !hasRole(principal, "SUPER_ADMIN")
                && !hasRole(principal, "PLATFORM_ADMIN")) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Hub or platform admin required");
        }
    }

    public static void requireAuthenticated(AuthUserPrincipal principal) {
        if (principal == null || principal.getUserId() == null) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Login required");
        }
    }

    private static boolean hasRole(AuthUserPrincipal principal, String role) {
        List<String> roles = principal.getRoles();
        return roles != null && roles.contains(role);
    }
}
