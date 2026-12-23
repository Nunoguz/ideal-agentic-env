# Transactional e-mail in Spring Boot

Read `email.md` first: it holds the decisions, the rules and the test list. The file is compiled by this plugin's CI and tested against a small SMTP server.

```java file=spring-postgres/src/main/java/com/example/library/mail/Mailer.java
package com.example.library.mail;

import com.example.library.jobs.Job;
import com.example.library.jobs.PermanentJobException;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import java.util.regex.Pattern;
import org.eclipse.angus.mail.smtp.SMTPAddressFailedException;
import org.eclipse.angus.mail.smtp.SMTPSendFailedException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

/** Sends the message of one job. Call it from a JobHandler, never from a request or inside a transaction. */
@Service
public class Mailer {

  /** The HTML comes from a template that escapes its values (Thymeleaf's th:text, or HtmlUtils.htmlEscape). */
  public record Message(String to, String subject, String text, String html) {}

  private static final Pattern ONE_ADDRESS = Pattern.compile("[^\\s@,;:<>()\"\\\\\\[\\]]+@[^\\s@,;:<>()\"\\\\\\[\\]]+");
  private final JavaMailSender sender;
  private final String from;

  public Mailer(JavaMailSender sender, @Value("${library.mail.from}") String from) {
    this.sender = sender;
    this.from = from;
  }

  public void send(Job job, Message message) throws MessagingException {
    // An address list or a line break here would add recipients or headers.
    if (!ONE_ADDRESS.matcher(message.to()).matches()) throw new PermanentJobException("The address is not valid.");
    if (message.subject().matches("(?s).*[\\r\\n].*")) throw new PermanentJobException("The subject has a line break.");
    MimeMessage mime = sender.createMimeMessage();
    MimeMessageHelper helper = new MimeMessageHelper(mime, true, "UTF-8");
    helper.setFrom(from);
    helper.setTo(message.to());
    helper.setSubject(message.subject());
    helper.setText(message.text(), message.html());
    // The job's id, so that a repeat can be recognized as one.
    mime.setHeader("Message-ID", "<" + job.id() + "@" + from.substring(from.indexOf('@') + 1) + ">");
    mime.setHeader("Auto-Submitted", "auto-generated"); // no answers from vacation responders
    try {
      sender.send(mime);
    } catch (MailException e) {
      int refusal = refusal(e);
      // The next try gets the same answer. The server's text can hold the address, so neither error keeps it.
      if (refusal >= 500) throw new PermanentJobException("Refused with " + refusal + ".");
      throw new IllegalStateException("Not sent: " + e.getClass().getSimpleName() + (refusal > 0 ? " " + refusal : "") + ".");
    }
  }

  /** The server's code for the recipient or the content. 0 for everything else, for example our own sign-in: that is tried again. */
  private static int refusal(MailException e) {
    if (!(e instanceof MailSendException failed)) return 0;
    for (Exception cause : failed.getMessageExceptions()) {
      for (Exception next = cause; next instanceof MessagingException m; next = m.getNextException()) {
        if (next instanceof SMTPAddressFailedException address) return address.getReturnCode();
        if (next instanceof SMTPSendFailedException content && !content.getCommand().startsWith("MAIL")) return content.getReturnCode();
      }
    }
    return 0;
  }
}
```

`spring-boot-starter-mail`, and `org.eclipse.angus:angus-mail` in compile scope: the starter has it for the running service only, and `Mailer` reads the
server's answer from its exceptions.

## application.yml

Two defaults are dangerous: there is **no time limit at all**, and TLS is not used.

```yaml
spring:
  mail:
    host: ${MAIL_HOST:localhost}
    port: ${MAIL_PORT:587}
    username: ${MAIL_USERNAME:}
    password: ${MAIL_PASSWORD:}
    properties:
      mail:
        smtp:
          connectiontimeout: 5000
          timeout: 10000
          writetimeout: 10000
          starttls:
            enable: true
            required: true
management:
  health:
    mail:
      enabled: false # a mail server that is away must not take the service out of the load balancer
```

## Use

A `JobHandler` (`jobs-stack.md`) loads the data by id, builds the message and calls `mailer.send(job, message)`. Templates: Thymeleaf with `th:text`;
`th:utext` does not escape. The message's language is a `Locale` you pass, not `LocaleContextHolder`: a job has no request.

In development Mailpit in Docker, port 1025, and `starttls.required: false` in the `local` profile only.
