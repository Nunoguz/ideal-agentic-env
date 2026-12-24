package com.example.library.jobs;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("library.jobs")
public record JobProperties(
    @DefaultValue("true") boolean enabled,
    @DefaultValue("30s") Duration timeout,
    @DefaultValue("10") int maxAttempts,
    @DefaultValue("5") int concurrency,
    @DefaultValue("1s") Duration idle) {}
