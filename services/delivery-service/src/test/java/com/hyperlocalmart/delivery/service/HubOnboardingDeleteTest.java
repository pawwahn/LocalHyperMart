package com.hyperlocalmart.delivery.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.delivery.client.TownClient;
import com.hyperlocalmart.delivery.client.UserClient;
import com.hyperlocalmart.delivery.client.VendorClient;
import com.hyperlocalmart.delivery.entity.DeliveryHub;
import com.hyperlocalmart.delivery.entity.HubAdmin;
import com.hyperlocalmart.delivery.repository.AgentHubLinkRepository;
import com.hyperlocalmart.delivery.repository.DeliveryAssignmentRepository;
import com.hyperlocalmart.delivery.repository.DeliveryHubRepository;
import com.hyperlocalmart.delivery.repository.HubAdminRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class HubOnboardingDeleteTest {

    @Mock private DeliveryHubRepository deliveryHubRepository;
    @Mock private HubAdminRepository hubAdminRepository;
    @Mock private AgentHubLinkRepository agentHubLinkRepository;
    @Mock private DeliveryAssignmentRepository deliveryAssignmentRepository;
    @Mock private TownClient townClient;
    @Mock private UserClient userClient;
    @Mock private VendorClient vendorClient;

    @InjectMocks private HubOnboardingService hubOnboardingService;

    private UUID hubId;
    private UUID townId;
    private UUID actorId;

    @BeforeEach
    void setUp() {
        hubId = UUID.randomUUID();
        townId = UUID.randomUUID();
        actorId = UUID.randomUUID();
    }

    @Test
    void deleteHub_rejectsWhenTownHasVendors() {
        DeliveryHub hub = DeliveryHub.builder().id(hubId).townId(townId).name("Test Hub").status("ACTIVE").build();
        when(deliveryHubRepository.findById(hubId)).thenReturn(Optional.of(hub));
        when(vendorClient.countVendorsInTown(townId)).thenReturn(2L);

        assertThatThrownBy(() -> hubOnboardingService.deleteHub(actorId, hubId))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("vendors");

        verify(deliveryHubRepository, never()).delete(any());
    }

    @Test
    void deleteHub_removesHubWhenEligible() {
        UUID adminUserId = UUID.randomUUID();
        DeliveryHub hub = DeliveryHub.builder().id(hubId).townId(townId).name("Test Hub").status("ACTIVE").build();
        HubAdmin admin = HubAdmin.builder().hubId(hubId).userId(adminUserId).status("ACTIVE").build();

        when(deliveryHubRepository.findById(hubId)).thenReturn(Optional.of(hub));
        when(vendorClient.countVendorsInTown(townId)).thenReturn(0L);
        when(deliveryAssignmentRepository.countByHubId(hubId)).thenReturn(0L);
        when(hubAdminRepository.findByHubId(hubId)).thenReturn(Optional.of(admin));

        hubOnboardingService.deleteHub(actorId, hubId);

        verify(agentHubLinkRepository).deleteByHubId(hubId);
        verify(hubAdminRepository).delete(admin);
        verify(deliveryHubRepository).delete(hub);
        verify(userClient).updateUserStatus(adminUserId, "DISABLED");
        verify(townClient).appendAdminAudit(eq("hubs"), eq("DELETE_HUB"), any(), eq(actorId), eq(townId), eq(hubId));
    }
}