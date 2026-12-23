package com.example.library.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;

class AbsoluteSessionLimitTests {

  private static boolean endedAfter(Duration age) throws Exception {
    MockHttpServletRequest request = new MockHttpServletRequest();
    MockHttpSession session = new MockHttpSession();
    request.setSession(session);
    new AbsoluteSessionLimit(Clock.offset(Clock.systemUTC(), age)).doFilter(request, new MockHttpServletResponse(), new MockFilterChain());
    return session.isInvalid();
  }

  @Test
  void endsAnOldSessionAndKeepsAYoungerOne() throws Exception {
    assertThat(endedAfter(Duration.ofDays(89))).isFalse();
    assertThat(endedAfter(Duration.ofDays(91))).isTrue();
  }
}
