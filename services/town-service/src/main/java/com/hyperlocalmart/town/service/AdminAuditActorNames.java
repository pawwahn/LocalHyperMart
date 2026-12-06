package com.hyperlocalmart.town.service;

import com.hyperlocalmart.town.client.UserClient;

final class AdminAuditActorNames {

    private AdminAuditActorNames() {}

    static String formatProfile(UserClient.ActorProfile profile) {
        if (profile == null) {
            return null;
        }
        return format(profile.firstName(), profile.lastName(), profile.phone());
    }

    static String format(String firstName, String lastName, String phone) {
        String name = joinName(firstName, lastName);
        if (!name.isEmpty()) {
            return name;
        }
        return formatPhone(phone);
    }

    private static String joinName(String firstName, String lastName) {
        String first = firstName == null ? "" : firstName.trim();
        String last = lastName == null ? "" : lastName.trim();
        if (first.isEmpty()) {
            return last;
        }
        if (last.isEmpty()) {
            return first;
        }
        return first + " " + last;
    }

    private static String formatPhone(String phone) {
        if (phone == null || phone.isBlank()) {
            return null;
        }
        String digits = phone.replaceAll("\\D", "");
        if (digits.length() >= 10) {
            String last10 = digits.substring(digits.length() - 10);
            return last10.substring(0, 5) + " " + last10.substring(5);
        }
        return phone.trim();
    }
}