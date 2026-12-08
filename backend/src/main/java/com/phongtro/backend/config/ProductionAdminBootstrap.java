package com.phongtro.backend.config;

import lombok.extern.slf4j.Slf4j;
import org.flywaydb.core.api.callback.BaseCallback;
import org.flywaydb.core.api.callback.Context;
import org.flywaydb.core.api.callback.Event;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Locale;
import java.util.UUID;

@Component
@Profile("prod")
@Slf4j
final class ProductionAdminBootstrap extends BaseCallback {

    // The original Flyway seeds are kept intact for databases that already applied them.
    private static final String V1_PASSWORD_HASH = "$2a$10$wO3l79wYl75c9s2wY4Zc..9L1sZ8c6sA0F2vY9L2y3r6w0bY8Y5k2";
    private static final String V2_PASSWORD_HASH = "$2a$10$efJsXiQ93Fx5JhldHrd4POdKShTbmr9yIdDzs2llPZXj1R2sz8c2u";

    private final PasswordEncoder passwordEncoder;
    private final String email;
    private final String password;

    ProductionAdminBootstrap(PasswordEncoder passwordEncoder,
                             @Value("${BOOTSTRAP_ADMIN_EMAIL:}") String email,
                             @Value("${BOOTSTRAP_ADMIN_PASSWORD:}") String password) {
        this.passwordEncoder = passwordEncoder;
        this.email = email.strip().toLowerCase(Locale.ROOT);
        this.password = password;
    }

    @Override
    public boolean supports(Event event, Context context) {
        return event == Event.AFTER_MIGRATE;
    }

    @Override
    public void handle(Event event, Context context) {
        try {
            Connection connection = context.getConnection();
            disableDevelopmentCredential(connection);
            if (hasValidBootstrapCredentials()) {
                createAdmin(connection);
            }
        } catch (SQLException exception) {
            throw new IllegalStateException("Could not prepare production administrator accounts", exception);
        }
    }

    private boolean hasValidBootstrapCredentials() {
        if (email.isEmpty() && password.isEmpty()) {
            return false;
        }
        if (!email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+") || email.length() > 150
                || email.equals(DataInitializer.DEVELOPMENT_ADMIN_EMAIL)) {
            log.warn("Administrator setup skipped: BOOTSTRAP_ADMIN_EMAIL needs a separate valid email address.");
            return false;
        }
        if (password.isBlank() || password.length() < 16
                || password.getBytes(StandardCharsets.UTF_8).length > 72) {
            log.warn("Administrator setup skipped: BOOTSTRAP_ADMIN_PASSWORD needs at least 16 characters and at most 72 UTF-8 bytes.");
            return false;
        }
        return true;
    }

    private void disableDevelopmentCredential(Connection connection) throws SQLException {
        try (var find = connection.prepareStatement("SELECT password_hash FROM users WHERE email = ? AND role = 'ADMIN' FOR UPDATE")) {
            find.setString(1, DataInitializer.DEVELOPMENT_ADMIN_EMAIL);
            try (var users = find.executeQuery()) {
                if (!users.next()) {
                    return;
                }
                String storedHash = users.getString("password_hash");
                if (!V1_PASSWORD_HASH.equals(storedHash) && !V2_PASSWORD_HASH.equals(storedHash)
                        && !passwordEncoder.matches(DataInitializer.DEVELOPMENT_ADMIN_PASSWORD, storedHash)) {
                    return;
                }
            }
        }
        try (var update = connection.prepareStatement("""
                UPDATE users SET password_hash = ?, status = 'INACTIVE', updated_at = CURRENT_TIMESTAMP
                WHERE email = ? AND role = 'ADMIN'
                """)) {
            update.setString(1, passwordEncoder.encode(UUID.randomUUID().toString()));
            update.setString(2, DataInitializer.DEVELOPMENT_ADMIN_EMAIL);
            update.executeUpdate();
        }
    }

    private void createAdmin(Connection connection) throws SQLException {
        try (var insert = connection.prepareStatement("""
                INSERT INTO users (email, password_hash, full_name, role, status)
                VALUES (?, ?, 'Quản trị viên SmartRental', 'ADMIN', 'ACTIVE')
                ON CONFLICT (email) DO NOTHING
                """)) {
            insert.setString(1, email);
            insert.setString(2, passwordEncoder.encode(password));
            if (insert.executeUpdate() == 1) {
                return;
            }
        }
        try (var find = connection.prepareStatement("SELECT role FROM users WHERE email = ?")) {
            find.setString(1, email);
            try (var users = find.executeQuery()) {
                if (users.next() && "ADMIN".equals(users.getString("role"))) {
                    return;
                }
            }
        }
        log.warn("Administrator setup skipped: BOOTSTRAP_ADMIN_EMAIL is already assigned to a non-admin account.");
    }
}
