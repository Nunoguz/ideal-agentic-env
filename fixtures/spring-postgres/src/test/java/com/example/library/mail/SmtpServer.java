package com.example.library.mail;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CopyOnWriteArrayList;

/** A small SMTP server without TLS: it keeps the messages, and answers `RCPT TO` and the message as a test wants. */
class SmtpServer implements AutoCloseable {

  final List<String> received = new CopyOnWriteArrayList<>();
  volatile String recipient = "250 ok";
  volatile String content = "250 ok";
  private final ServerSocket server;

  SmtpServer() {
    try {
      server = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    Thread.ofVirtual().start(() -> {
      while (!server.isClosed()) {
        try {
          Socket socket = server.accept();
          Thread.ofVirtual().start(() -> talk(socket));
        } catch (IOException e) {
          return; // closed
        }
      }
    });
  }

  int port() {
    return server.getLocalPort();
  }

  private void talk(Socket socket) {
    try (socket; var in = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8))) {
      StringBuilder data = null;
      answer(socket, "220 test");
      for (String line = in.readLine(); line != null; line = in.readLine()) {
        if (data != null && !line.equals(".")) {
          data.append(line).append('\n');
        } else if (data != null) {
          received.add(data.toString());
          data = null;
          answer(socket, content);
        } else {
          String command = line.toUpperCase(Locale.ROOT);
          if (command.equals("DATA")) data = new StringBuilder();
          answer(socket, command.startsWith("RCPT TO") ? recipient : command.equals("DATA") ? "354 go" : command.equals("STARTTLS") ? "502 no TLS here" : "250 ok");
          if (command.equals("QUIT")) return;
        }
      }
    } catch (IOException e) {
      // the client went away
    }
  }

  private static void answer(Socket socket, String text) throws IOException {
    socket.getOutputStream().write((text + "\r\n").getBytes(StandardCharsets.UTF_8));
  }

  @Override
  public void close() throws IOException {
    server.close();
  }
}
