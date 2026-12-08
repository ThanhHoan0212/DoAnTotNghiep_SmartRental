package com.phongtro.backend.config;

import com.phongtro.backend.entity.Role;
import com.phongtro.backend.entity.User;
import com.phongtro.backend.entity.UserStatus;
import com.phongtro.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@Profile("!prod & (local | dev | test | default)")
@RequiredArgsConstructor
public class DataInitializer implements ApplicationRunner {

    static final String DEVELOPMENT_ADMIN_EMAIL = "admin@phongtro.vn";
    static final String DEVELOPMENT_ADMIN_PASSWORD = "Admin@123";

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Override
    public void run(ApplicationArguments args) {
        userRepository.findByEmail(DEVELOPMENT_ADMIN_EMAIL).ifPresentOrElse(
                admin -> {
                    if (!passwordEncoder.matches(DEVELOPMENT_ADMIN_PASSWORD, admin.getPasswordHash())) {
                        log.info("Cập nhật lại mật khẩu băm chuẩn cho tài khoản Admin: admin@phongtro.vn");
                        admin.setPasswordHash(passwordEncoder.encode(DEVELOPMENT_ADMIN_PASSWORD));
                        admin.setStatus(UserStatus.ACTIVE);
                        userRepository.save(admin);
                        log.info("Đã cập nhật mật khẩu thành công cho admin@phongtro.vn");
                    }
                },
                () -> {
                    log.info("Khởi tạo tài khoản Admin mặc định: admin@phongtro.vn");
                    User admin = User.builder()
                            .email(DEVELOPMENT_ADMIN_EMAIL)
                            .passwordHash(passwordEncoder.encode(DEVELOPMENT_ADMIN_PASSWORD))
                            .fullName("Hệ Thống Quản Trị Viên")
                            .phone("0900000000")
                            .role(Role.ADMIN)
                            .status(UserStatus.ACTIVE)
                            .build();
                    userRepository.save(admin);
                    log.info("Đã khởi tạo tài khoản admin@phongtro.vn thành công");
                }
        );
    }
}
