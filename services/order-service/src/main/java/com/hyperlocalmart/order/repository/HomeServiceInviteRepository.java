package com.hyperlocalmart.order.repository;

import com.hyperlocalmart.order.entity.HomeServiceInvite;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HomeServiceInviteRepository extends JpaRepository<HomeServiceInvite, UUID> {

    List<HomeServiceInvite> findByOrderIdOrderByRoundNoAscInvitedAtAsc(UUID orderId);

    List<HomeServiceInvite> findByTechnicianUserIdAndInviteStatusOrderByInvitedAtDesc(
            UUID technicianUserId, String inviteStatus);

    List<HomeServiceInvite> findByTechnicianUserIdAndInviteStatusInOrderByInvitedAtDesc(
            UUID technicianUserId, Collection<String> inviteStatuses);

    Optional<HomeServiceInvite> findByOrderIdAndTechnicianUserIdAndInviteStatus(
            UUID orderId, UUID technicianUserId, String inviteStatus);

    List<HomeServiceInvite> findByInviteStatusAndExpiresAtBefore(String inviteStatus, Instant expiresAt);

    List<HomeServiceInvite> findByInviteStatusInAndExpiresAtBefore(Collection<String> inviteStatuses, Instant expiresAt);
}
