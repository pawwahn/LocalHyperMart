package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.client.DeliveryClient;
import com.hyperlocalmart.user.config.InviteProperties;
import com.hyperlocalmart.user.config.LoginProperties;
import com.hyperlocalmart.user.config.OtpProperties;
import com.hyperlocalmart.user.config.SmsGatewayHubProperties;
import com.hyperlocalmart.user.dto.request.ForgotPasswordRequest;
import com.hyperlocalmart.user.dto.request.LoginRequest;
import com.hyperlocalmart.user.dto.request.RegisterRequest;
import com.hyperlocalmart.user.dto.response.LoginFlowResponse;
import com.hyperlocalmart.user.dto.response.RegisterResponse;
import com.hyperlocalmart.user.entity.Role;
import com.hyperlocalmart.user.entity.RoleName;
import com.hyperlocalmart.user.entity.User;
import com.hyperlocalmart.user.entity.UserStatus;
import com.hyperlocalmart.user.repository.LoginChallengeRepository;
import com.hyperlocalmart.user.repository.RefreshTokenRepository;
import com.hyperlocalmart.user.repository.RoleRepository;
import com.hyperlocalmart.user.repository.UserRepository;
import com.hyperlocalmart.user.security.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Instant;
import java.util.HashSet;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock private UserRepository userRepository;
    @Mock private RoleRepository roleRepository;
    @Mock private RefreshTokenRepository refreshTokenRepository;
    @Mock private LoginChallengeRepository loginChallengeRepository;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private JwtService jwtService;
    @Mock private ReferralService referralService;
    @Mock private PhoneOtpService phoneOtpService;
    @Mock private DeliveryClient deliveryClient;

    private LoginProperties loginProperties;
    private OtpProperties otpProperties;
    private InviteProperties inviteProperties;
    private SmsGatewayHubProperties smsGatewayHubProperties;

    private AuthService authService;

    @BeforeEach
    void setUp() {
        loginProperties = new LoginProperties();
        loginProperties.setMaxFailedAttempts(5);
        loginProperties.setLockDurationMinutes(30);
        otpProperties = new OtpProperties();
        inviteProperties = new InviteProperties();
        inviteProperties.setRequireTerms(false);
        inviteProperties.setBuyerPhones("");
        smsGatewayHubProperties = new SmsGatewayHubProperties();
        smsGatewayHubProperties.setRequireLoginOtp(false);
        authService = new AuthService(
                userRepository,
                roleRepository,
                refreshTokenRepository,
                loginChallengeRepository,
                passwordEncoder,
                jwtService,
                loginProperties,
                otpProperties,
                inviteProperties,
                referralService,
                phoneOtpService,
                smsGatewayHubProperties,
                deliveryClient);
    }

    @Test
    void register_createsBuyerUser() {
        RegisterRequest request = new RegisterRequest();
        request.setPhone("9876543210");
        request.setPassword("Password@1");
        request.setFirstName("Ravi");
        request.setLastName("Kumar");
        request.setAcceptedTerms(true);
        request.setOtp("111111");

        when(userRepository.findByPhone(request.getPhone())).thenReturn(Optional.empty());
        when(roleRepository.findByName(RoleName.BUYER)).thenReturn(Optional.of(Role.builder().name(RoleName.BUYER).build()));
        when(passwordEncoder.encode(request.getPassword())).thenReturn("hashed");
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> {
            User user = invocation.getArgument(0);
            user.setId(UUID.randomUUID());
            return user;
        });

        RegisterResponse response = authService.register(request);

        assertThat(response.getRole()).isEqualTo("BUYER");
        verify(phoneOtpService).verifyForPurpose(eq("9876543210"), any(), eq("111111"));
    }

    @Test
    void register_addsBuyerRoleToExistingUser() {
        RegisterRequest request = new RegisterRequest();
        request.setPhone("9000016054");
        request.setPassword("Password@1");
        request.setFirstName("Pavan");
        request.setLastName("Kota");
        request.setAcceptedTerms(true);
        request.setOtp("111111");

        Role superAdminRole = Role.builder().id(UUID.randomUUID()).name(RoleName.SUPER_ADMIN).build();
        User user = User.builder()
                .id(UUID.randomUUID())
                .phone("9000016054")
                .passwordHash("hashed")
                .firstName("Pavan")
                .lastName("Kota")
                .status(UserStatus.ACTIVE)
                .phoneVerifiedAt(Instant.now())
                .userRoles(new HashSet<>())
                .build();
        user.getUserRoles().add(com.hyperlocalmart.user.entity.UserRole.builder()
                .user(user)
                .role(superAdminRole)
                .build());

        when(userRepository.findByPhone("9000016054")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches(request.getPassword(), user.getPasswordHash())).thenReturn(true);
        when(roleRepository.findByName(RoleName.BUYER)).thenReturn(Optional.of(Role.builder().name(RoleName.BUYER).build()));
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        RegisterResponse response = authService.register(request);

        assertThat(response.getRole()).isEqualTo("BUYER");
        assertThat(user.getUserRoles()).hasSize(2);
        verify(userRepository).save(user);
    }

    @Test
    void register_rejectsExistingBuyer() {
        RegisterRequest request = new RegisterRequest();
        request.setPhone("9876543210");
        request.setPassword("Password@1");
        request.setFirstName("Ravi");
        request.setAcceptedTerms(true);
        request.setOtp("111111");

        User user = activeUser();
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> authService.register(request))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("Already registered as a buyer");
        verify(userRepository, never()).save(any());
    }

    @Test
    void register_requiresTermsWhenConfigured() {
        inviteProperties.setRequireTerms(true);
        RegisterRequest request = new RegisterRequest();
        request.setPhone("9876543210");
        request.setPassword("Password@1");
        request.setFirstName("Ravi");
        request.setAcceptedTerms(false);
        request.setOtp("111111");

        assertThatThrownBy(() -> authService.register(request))
                .isInstanceOf(BusinessException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.VALIDATION_ERROR);
        verify(userRepository, never()).save(any());
    }

    @Test
    void login_returnsTokensOnSuccess() {
        LoginRequest request = new LoginRequest();
        request.setPhone("9876543210");
        request.setPassword("Password@1");

        User user = activeUser();
        when(userRepository.findByPhone(request.getPhone())).thenReturn(Optional.of(user));
        when(passwordEncoder.matches(request.getPassword(), user.getPasswordHash())).thenReturn(true);
        when(jwtService.generateAccessToken(any(), anyString(), any())).thenReturn("access-token");
        when(jwtService.accessTokenExpiresInSeconds()).thenReturn(3600L);
        when(jwtService.refreshTokenExpiresAt()).thenReturn(Instant.now().plusSeconds(604800));

        LoginFlowResponse response = authService.login(request);

        assertThat(response.getStep()).isEqualTo(LoginFlowResponse.Step.COMPLETE);
        assertThat(response.getAuth().getAccessToken()).isEqualTo("access-token");
    }

    @Test
    void login_pendingPhoneAgent_requiresActivationUnlessSuperAdminBypass() {
        LoginRequest request = new LoginRequest();
        request.setPhone("9876543210");
        request.setPassword("Password@1");

        Role agentRole = Role.builder().id(UUID.randomUUID()).name(RoleName.DELIVERY_AGENT).build();
        User user = User.builder()
                .id(UUID.randomUUID())
                .phone("9876543210")
                .passwordHash("hashed")
                .status(UserStatus.PENDING_PHONE)
                .userRoles(new HashSet<>())
                .build();
        user.getUserRoles().add(com.hyperlocalmart.user.entity.UserRole.builder()
                .user(user)
                .role(agentRole)
                .build());

        when(userRepository.findByPhone(request.getPhone())).thenReturn(Optional.of(user));
        when(deliveryClient.isAgentLoginWithoutPhoneVerificationAllowed(user.getId())).thenReturn(false);

        LoginFlowResponse blocked = authService.login(request);
        assertThat(blocked.getStep()).isEqualTo(LoginFlowResponse.Step.ACTIVATION_REQUIRED);

        when(deliveryClient.isAgentLoginWithoutPhoneVerificationAllowed(user.getId())).thenReturn(true);
        when(passwordEncoder.matches(request.getPassword(), user.getPasswordHash())).thenReturn(true);
        when(jwtService.generateAccessToken(any(), anyString(), any())).thenReturn("access-token");
        when(jwtService.accessTokenExpiresInSeconds()).thenReturn(3600L);
        when(jwtService.refreshTokenExpiresAt()).thenReturn(Instant.now().plusSeconds(604800));

        LoginFlowResponse allowed = authService.login(request);
        assertThat(allowed.getStep()).isEqualTo(LoginFlowResponse.Step.COMPLETE);
    }

    @Test
    void forgotPassword_sendsOtp() {
        ForgotPasswordRequest request = new ForgotPasswordRequest();
        request.setPhone("9876543210");
        when(userRepository.findByPhone("9876543210")).thenReturn(Optional.of(activeUser()));

        authService.forgotPassword(request);

        verify(phoneOtpService).issueAndSend(eq("9876543210"), any(), isNull());
    }

    private User activeUser() {
        Role buyerRole = Role.builder().id(UUID.randomUUID()).name(RoleName.BUYER).build();
        User user = User.builder()
                .id(UUID.randomUUID())
                .phone("9876543210")
                .passwordHash("hashed")
                .status(UserStatus.ACTIVE)
                .phoneVerifiedAt(Instant.now())
                .userRoles(new HashSet<>())
                .build();
        user.getUserRoles().add(com.hyperlocalmart.user.entity.UserRole.builder()
                .user(user)
                .role(buyerRole)
                .build());
        return user;
    }
}