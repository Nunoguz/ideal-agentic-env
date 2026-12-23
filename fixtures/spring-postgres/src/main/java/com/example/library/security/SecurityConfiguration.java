package com.example.library.security;

import jakarta.servlet.http.HttpServletResponse;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.logout.HttpStatusReturningLogoutSuccessHandler;
import org.springframework.security.web.context.SecurityContextHolderFilter;

/** Cookie sessions for a single-page application: closed by default, CSRF on, answers instead of redirects. */
@Configuration(proxyBeanMethods = false)
class SecurityConfiguration {

  @Bean
  SecurityFilterChain security(HttpSecurity http) throws Exception {
    return http
        .authorizeHttpRequests(requests -> requests
            .requestMatchers("/actuator/health/**").permitAll()
            .anyRequest().authenticated())
        .csrf(csrf -> csrf.spa())
        .requestCache(cache -> cache.disable()) // otherwise every refused request creates a session
        .formLogin(login -> login
            .loginPage("/sign-in") // the application's own page; without it Spring generates one
            .loginProcessingUrl("/auth/sign-in")
            .successHandler((request, response, user) -> response.setStatus(HttpServletResponse.SC_NO_CONTENT))
            // The same answer for an unknown account, a wrong password and a locked account.
            .failureHandler((request, response, error) -> response.setStatus(HttpServletResponse.SC_UNAUTHORIZED)))
        .logout(logout -> logout
            .logoutUrl("/auth/sign-out")
            .logoutSuccessHandler(new HttpStatusReturningLogoutSuccessHandler(HttpStatus.NO_CONTENT)))
        .exceptionHandling(errors -> errors.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
        .addFilterBefore(new AbsoluteSessionLimit(Clock.systemUTC()), SecurityContextHolderFilter.class)
        .build();
  }
}
