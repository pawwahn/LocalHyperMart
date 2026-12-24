package com.hyperlocalmart.user.security;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.entity.RoleName;

import java.util.Collection;

public final class ServiceTechnicianAdminAuth {

    private ServiceTechnicianAdminAuth() {}

    /** Town hub admin or platform super admin. */
    public static void requireSuperOrHubAdmin(Collection<String> roles) {
        if (hasRole(roles, RoleName.SUPER_ADMIN) || hasRole(roles, RoleName.HUB_ADMIN)) {
            return;
        }
        throw new BusinessException(ErrorCode.FORBIDDEN, "Hub admin or super admin role required");
    }

    /** Skillset and profile edits stay with the app admin. Hub may only view. */
    public static void requireSuperAdmin(Collection<String> roles) {
        if (hasRole(roles, RoleName.SUPER_ADMIN)) {
            return;
        }
        throw new BusinessException(ErrorCode.FORBIDDEN, "Only app admin can edit technician skills");
    }

    private static boolean hasRole(Collection<String> roles, RoleName role) {
        if (roles == null) {
            return false;
        }
        return roles.contains(role.name());
    }
}