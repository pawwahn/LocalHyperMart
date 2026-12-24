package com.hyperlocalmart.user.security;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.entity.RoleName;

import java.util.Collection;

public final class ServiceTechnicianRoleAuth {

    private ServiceTechnicianRoleAuth() {}

    public static void requireServiceTechnician(AuthUserPrincipal principal) {
        if (principal == null || principal.getUserId() == null) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "Login required");
        }
        if (!hasRole(principal.getRoles(), RoleName.SERVICE_TECHNICIAN)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Service technician account required");
        }
    }

    private static boolean hasRole(Collection<String> roles, RoleName role) {
        if (roles == null) {
            return false;
        }
        return roles.contains(role.name());
    }
}