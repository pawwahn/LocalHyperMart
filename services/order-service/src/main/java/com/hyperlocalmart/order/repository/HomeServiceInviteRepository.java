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

    long countByTechnicianUserId(UUID technicianUserId);

    long countByTechnicianUserIdAndInviteStatus(UUID technicianUserId, String inviteStatus);

    long countByTechnicianUserIdAndInviteStatusIn(UUID technicianUserId, Collection<String> inviteStatuses);

    long countByTechnicianUserIdAndInvitedAtGreaterThanEqualAndInvitedAtLessThan(
            UUID technicianUserId, Instant from, Instant to);

    long countByTechnicianUserIdAndInviteStatusAndRespondedAtGreaterThanEqualAndRespondedAtLessThan(
            UUID technicianUserId, String inviteStatus, Instant from, Instant to);

    List<HomeServiceInvite> findByTechnicianUserIdAndInvitedAtGreaterThanEqualAndInvitedAtLessThanOrderByInvitedAtDesc(
            UUID technicianUserId, Instant from, Instant to);

    List<HomeServiceInvite> findByTechnicianUserIdAndRespondedAtGreaterThanEqualAndRespondedAtLessThanOrderByRespondedAtDesc(
            UUID technicianUserId, Instant from, Instant to);
}
