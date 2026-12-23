package com.example.library.mail;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.library.jobs.Job;
import com.example.library.jobs.PermanentJobException;
import com.example.library.mail.Mailer.Message;
import java.io.IOException;
import java.util.Properties;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mail.javamail.JavaMailSenderImpl;

/** The settings of application.yml, and what the mail server answers. No Spring context. */
class MailerTests {

  private static final Message MESSAGE = new Message("ada@example.test", "Your book", "It is here.", "<p>It is here.</p>");
  private final Job job = new Job(UUID.randomUUID(), "mail", "{}", 1);
  private SmtpServer server;
  private JavaMailSenderImpl sender;
  private Mailer mailer;

  @BeforeEach
  void start() {
    server = new SmtpServer();
    var yaml = new YamlPropertiesFactoryBean();
    yaml.setResources(new ClassPathResource("application.yml"));
    Properties mail = new Properties();
    yaml.getObject().forEach((key, value) -> {
      String prefix = "spring.mail.properties.";
      if (key.toString().startsWith(prefix)) mail.setProperty(key.toString().substring(prefix.length()), value.toString());
    });
    sender = new JavaMailSenderImpl();
    sender.setJavaMailProperties(mail);
    sender.setHost("127.0.0.1");
    sender.setPort(server.port());
    mailer = new Mailer(sender, "no-reply@library.example");
  }

  @AfterEach
  void stop() throws IOException {
    server.close();
  }

  /** The test server has no TLS. */
  private void withoutTls() {
    sender.getJavaMailProperties().setProperty("mail.smtp.starttls.required", "false");
  }

  @Test
  void nothingIsSentWithoutTlsAndNoWaitIsEndless() {
    assertThatThrownBy(() -> mailer.send(job, MESSAGE)).isInstanceOf(IllegalStateException.class);
    assertThat(server.received).isEmpty();
    assertThat(sender.getJavaMailProperties()).containsKeys("mail.smtp.connectiontimeout", "mail.smtp.timeout", "mail.smtp.writetimeout");
  }

  @Test
  void aMessageHasTextAndHtmlAndTheJobsIdInEveryAttempt() throws Exception {
    withoutTls();
    mailer.send(job, MESSAGE);
    mailer.send(job, MESSAGE); // the second attempt of the same job
    assertThat(server.received).hasSize(2).allSatisfy(data -> assertThat(data)
        .contains("Message-ID: <" + job.id() + "@library.example>", "Auto-Submitted: auto-generated", "multipart/alternative", "To: ada@example.test"));
  }

  @Test
  void anAddressOrASubjectCannotAddRecipientsOrHeaders() {
    withoutTls();
    for (String to : new String[] {"a@x.test, b@x.test", "a@x.test\r\nBcc: b@x.test", "Eve <a@x.test>", "a@x.test;b@x.test", "nobody", "g: a@x.test;"}) {
      assertThatThrownBy(() -> mailer.send(job, new Message(to, "Hi", "", ""))).as(to).isInstanceOf(PermanentJobException.class);
    }
    assertThatThrownBy(() -> mailer.send(job, new Message("a@x.test", "Hi\r\nBcc: b@x.test", "", ""))).isInstanceOf(PermanentJobException.class);
    assertThat(server.received).isEmpty();
  }

  @Test
  void aRefusalForGoodEndsTheJobAndARefusalForNowIsTriedAgain() {
    withoutTls();
    server.recipient = "550 no such user ada@example.test";
    assertThatThrownBy(() -> mailer.send(job, MESSAGE)).isInstanceOf(PermanentJobException.class).hasMessage("Refused with 550.");
    server.recipient = "451 try later ada@example.test";
    assertThatThrownBy(() -> mailer.send(job, MESSAGE)).isInstanceOf(IllegalStateException.class).hasMessage("Not sent: MailSendException 451.");
    server.recipient = "250 ok";
    server.content = "554 content refused";
    assertThatThrownBy(() -> mailer.send(job, MESSAGE)).isInstanceOf(PermanentJobException.class);
    server.content = "250 ok";
    assertThatCode(() -> mailer.send(job, MESSAGE)).doesNotThrowAnyException();
  }

  @Test
  void aServerThatIsAwayIsTriedAgain() throws IOException {
    server.close();
    assertThatThrownBy(() -> mailer.send(job, MESSAGE)).isInstanceOf(IllegalStateException.class);
  }
}
