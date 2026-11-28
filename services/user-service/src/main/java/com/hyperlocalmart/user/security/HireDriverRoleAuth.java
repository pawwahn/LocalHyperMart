package com.hyperlocalmart.user.security;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.entity.RoleName;

import java.util.Collection;

public final class HireDriverRoleAuth {

    private HireDriverRoleAuth() {}

    public static void requireHireDriver(AuthUserPrincipal principal) {
        if (principal == null || principal.getUserId() == null) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Login required");
        }
        if (!hasRole(principal.getRoles(), RoleName.HIRE_DRIVER)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Hire driver account required");
        }
    }

    private static boolean hasRole(Collection<String> roles, RoleName role) {
        if (roles == null) {
            return false;
        }
        return roles.contains(role.name());
    }
}