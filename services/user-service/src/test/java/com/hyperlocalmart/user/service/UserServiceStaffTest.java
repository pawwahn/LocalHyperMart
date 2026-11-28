package com.hyperlocalmart.user.service;

import com.hyperlocalmart.user.dto.request.CreateStaffUserRequest;
import com.hyperlocalmart.user.dto.response.StaffUserResponse;
import com.hyperlocalmart.user.entity.Role;
import com.hyperlocalmart.user.entity.RoleName;
import com.hyperlocalmart.user.entity.User;
import com.hyperlocalmart.user.entity.UserRole;
import com.hyperlocalmart.user.entity.UserStatus;
import com.hyperlocalmart.user.repository.RoleRepository;
import com.hyperlocalmart.user.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Instant;
import java.util.HashSet;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class UserServiceStaffTest {

    @Mock private UserRepository userRepository;
    @Mock private RoleRepository roleRepository;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private PhoneOtpService phoneOtpService;

    @InjectMocks private UserService userService;

    @Test
    void createStaffUser_addsHubAdminRoleToExistingSuperAdmin() {
        String phone = "9000016054";
        UUID townId = UUID.randomUUID();

        CreateStaffUserRequest request = new CreateStaffUserRequest();
        request.setPhone(phone);
        request.setPassword("Password@1");
        request.setFirstName("Pavan");
        request.setRole(RoleName.HUB_ADMIN);
        request.setTownId(townId);

        Role superRole = Role.builder().id(UUID.randomUUID()).name(RoleName.SUPER_ADMIN).build();
        Role hubRole = Role.builder().id(UUID.randomUUID()).name(RoleName.HUB_ADMIN).build();

        User user = User.builder()
                .id(UUID.randomUUID())
                .phone(phone)
                .passwordHash("hashed")
                .firstName("Pavan")
                .status(UserStatus.ACTIVE)
                .phoneVerifiedAt(Instant.now())
                .userRoles(new HashSet<>())
                .build();
        user.getUserRoles().add(UserRole.builder().user(user).role(superRole).build());

        when(userRepository.existsByPhone(phone)).thenReturn(true);
        when(userRepository.findWithRolesByPhone(phone)).thenReturn(Optional.of(user));
        when(roleRepository.findByName(RoleName.HUB_ADMIN)).thenReturn(Optional.of(hubRole));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        StaffUserResponse response = userService.createStaffUser(request);

        assertThat(response.getRole()).isEqualTo("HUB_ADMIN");
        assertThat(user.getUserRoles()).hasSize(2);
        verify(phoneOtpService, never()).issueAndSend(any(), any(), any());
        verify(passwordEncoder, never()).encode(any());
    }
}