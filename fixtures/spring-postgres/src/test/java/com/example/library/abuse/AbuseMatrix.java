package com.example.library.abuse;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.mock.web.MockHttpServletResponse;

/** Who may do what, as requests. An empty list is the passing test. */
public final class AbuseMatrix {

  /** The test client of the application. {@code user} is null for nobody signed in, {@code json} for no body. */
  public interface Send {
    MockHttpServletResponse send(String method, String path, String user, String json) throws Exception;
  }

  public interface Create {
    /** Creates a record of the owner and returns its id. Called for every request. */
    Object create() throws Exception;
  }

  public interface Read {
    /** Reads that record, to see whether a refused request changed it all the same. */
    Object read(Object id) throws Exception;
  }

  /** The user of the access matrix and the status this user gets. */
  public record Expect(String user, int status) {}

  /**
   * @param action as in the OpenAPI document: {@code GET /api/orders/{id}}
   * @param json a valid body, so that a refusal comes from the permission and not from the validation
   */
  public record Rule(String action, String json, Expect... expect) {}

  private AbuseMatrix() {}

  public static List<String> findAbuse(Send client, List<Rule> rules, Create create, Read read) throws Exception {
    var found = new ArrayList<String>();
    for (Rule rule : rules) {
      String[] action = rule.action().split(" ");
      for (Expect expect : rule.expect()) {
        Object id = create.create();
        Object before = read.read(id);
        int status = client.send(action[0], action[1].replaceAll("\\{\\w+}", id.toString()), expect.user(), rule.json()).getStatus();
        String who = rule.action() + " as " + Objects.requireNonNullElse(expect.user(), "nobody");
        if (status != expect.status()) found.add(who + ": " + status + " instead of " + expect.status());
        if (expect.status() >= 400 && !Objects.equals(before, read.read(id))) found.add(who + ": the record changed");
      }
    }
    return found;
  }

  /** Operations ("GET /path") that no rule covers: a new endpoint fails until somebody decides who may call it. */
  public static List<String> uncovered(List<String> operations, List<Rule> rules, String... open) {
    Set<String> isOpen = Set.copyOf(Arrays.asList(open));
    return operations.stream().filter(o -> !isOpen.contains(o) && rules.stream().noneMatch(r -> r.action().equals(o))).sorted().toList();
  }

  public interface Stored {
    /** The created record where every column shows, not only those of the answer. */
    Map<String, ?> stored(MockHttpServletResponse reply) throws Exception;
  }

  public interface ToJson {
    String write(Object value) throws Exception;
  }

  /** Sends each field that a client must not set, one at a time, with a valid body. It must be refused (4xx) or have no effect. */
  public static List<String> findExtraFields(Send client, String action, String user, Map<String, ?> valid, Map<String, ?> extra, ToJson json, Stored stored) throws Exception {
    var found = new ArrayList<String>();
    String[] parts = action.split(" ");
    for (var field : extra.entrySet()) {
      Map<String, Object> body = new LinkedHashMap<>(valid);
      body.put(field.getKey(), field.getValue());
      MockHttpServletResponse reply = client.send(parts[0], parts[1], user, json.write(body));
      if (reply.getStatus() >= 500) found.add(action + " with \"" + field.getKey() + "\": " + reply.getStatus());
      if (reply.getStatus() < 400 && field.getValue().equals(stored.stored(reply).get(field.getKey()))) found.add(action + ": a client can set \"" + field.getKey() + "\"");
    }
    return found;
  }
}
