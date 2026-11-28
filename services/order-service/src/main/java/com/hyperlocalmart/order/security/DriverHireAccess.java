package com.hyperlocalmart.order.security;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;

import java.util.List;

public final class DriverHireAccess {

    private DriverHireAccess() {}

    public static void requireBuyer(AuthUserPrincipal principal) {
        requireAuthenticated(principal);
        if (hasRole(principal, "HIRE_DRIVER") && !hasRole(principal, "BUYER")) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Use the buyer app for this action");
        }
    }

    public static void requireHireDriver(AuthUserPrincipal principal) {
        requireAuthenticated(principal);
        if (!hasRole(principal, "HIRE_DRIVER")) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Hire driver account required");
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