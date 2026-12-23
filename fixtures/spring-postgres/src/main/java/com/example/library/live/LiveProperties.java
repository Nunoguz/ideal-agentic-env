package com.example.library.live;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("library.live")
public record LiveProperties(@DefaultValue("20s") Duration heartbeat, @DefaultValue("15m") Duration maxAge, @DefaultValue("10") int perUser) {}
