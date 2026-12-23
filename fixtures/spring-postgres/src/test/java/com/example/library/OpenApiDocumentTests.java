package com.example.library;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

/** Writes the OpenAPI document of the running API, so the committed copy is always the real one. */
@SpringBootTest(properties = {
  "springdoc.default-produces-media-type=application/json",
  "springdoc.writer-with-default-pretty-printer=true",
  "springdoc.writer-with-order-by-keys=true"
})
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class OpenApiDocumentTests {

  @Autowired MockMvc mvc;

  @Test
  void writesTheCommittedDocument() throws Exception {
    String document = mvc.perform(get("/v3/api-docs").with(user("synthetic"))).andReturn().getResponse().getContentAsString();
    assertThat(document).contains("\"/api/reservations/{id}\"").doesNotContain("_1\"", "*/*");
    Files.writeString(Path.of("openapi.json"), document.replace("\r\n", "\n") + "\n");
  }
}
