package com.hyperlocalmart.user.security;

import com.hyperlocalmart.common.exception.BusinessException;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ServiceTechnicianAdminAuthTest {

    @Test
    void hubAdminCanListButCannotEditSkills() {
        assertThatCode(() -> ServiceTechnicianAdminAuth.requireSuperOrHubAdmin(List.of("HUB_ADMIN")))
                .doesNotThrowAnyException();
        assertThatThrownBy(() -> ServiceTechnicianAdminAuth.requireSuperAdmin(List.of("HUB_ADMIN")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("Only app admin can edit technician skills");
    }

    @Test
    void superAdminCanEditSkills() {
        assertThatCode(() -> ServiceTechnicianAdminAuth.requireSuperAdmin(List.of("SUPER_ADMIN")))
                .doesNotThrowAnyException();
    }
}
