package shop.snak;

import static shop.snak.Store.*;

import com.fasterxml.jackson.databind.node.*;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Transactional;

@org.springframework.stereotype.Service
@Transactional
class Service {

  @Autowired
  JdbcTemplate db;

  @Autowired
  BCryptPasswordEncoder encoder;

  @Value("${demo}")
  boolean demo;

  private final Map<String, Deque<Long>> attempts = new HashMap<>();

  private void lock() {
    db.queryForObject(
      "select id from shop where id=1 for update",
      Integer.class
    );
  }

  private boolean empty() {
    return db.queryForObject("select count(*) from staff", Integer.class) == 0;
  }

  private void staff(String name, String password, String role) {
    check(
      name.matches("[a-zA-Z0-9._-]{2,32}") &&
        password.length() >= 10 &&
        password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 72,
      "Identifiant simple et mot de passe de 10 à 72 octets requis"
    );
    db.update(
      "insert into staff(login,hash,role) values(?,?,?)",
      name,
      encoder.encode(password),
      role
    );
  }

  @org.springframework.context.event.EventListener(
    org.springframework.boot.context.event.ApplicationReadyEvent.class
  )
  public void seed() {
    lock();
    if (!demo) return;
    if (!empty()) {
      MenuExpansion.upgrade(new Store(db, "patron"));
      return;
    }
    staff("patron", "Demo-patron1", "OWNER");
    staff("caisse", "Demo-caisse1", "CASH");
    staff("chef", "Demo-cuisine1", "COOK");
    var s = new Store(db, "patron");
    Demo.load(s);
    MenuExpansion.upgrade(s);
    s.saveShop();
  }

  public String authenticate(String op, ObjectNode b, String ip) {
    var name = required(b, "login");
    var pass = required(b, "password");
    synchronized (attempts) {
      var q = attempts.computeIfAbsent(ip, k -> new ArrayDeque<>());
      long now = System.currentTimeMillis();
      q.removeIf(t -> now - t > 60000);
      check(q.size() < 10, "Trop de tentatives. Attendez une minute.");
      q.add(now);
    }
    if (op.equals("setup")) {
      lock();
      allow(empty());
      staff(name, pass, "OWNER");
    } else {
      var hashes = db.queryForList(
        "select hash from staff where active and login=?",
        String.class,
        name
      );
      check(
        !hashes.isEmpty() && encoder.matches(pass, hashes.getFirst()),
        "Identifiants incorrects"
      );
    }
    synchronized (attempts) {
      attempts.remove(ip);
    }
    return name;
  }

  @Transactional(
    isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ,
    readOnly = true
  )
  public ObjectNode state(String actor, String from, String to, int shift) {
    var s = new Store(db, actor);
    var out = obj().put("role", s.role).put("demo", demo).put("setup", empty());
    if (s.role.isEmpty()) return out;
    var today = LocalDate.now(zone).toString();
    out
      .put("login", actor)
      .put("today", today)
      .put("delay", s.shop.path("delay").asInt());
    Sales.board(
      s,
      out,
      from.isEmpty() ? today : from,
      to.isEmpty() ? today : to
    );
    if (!s.cook()) {
      out.set("shop", s.shop);
      out.put("shift", s.shift);
      out.set(
        "carts",
        s.rows(
          "select body - 'proof' from drafts where not sold and body->>'name'<>'' order by body->>'name'"
        )
      );
      Catalog.view(s, out, false);
      Reporting.view(
        s,
        out,
        from.isEmpty() ? today : from,
        to.isEmpty() ? today : to,
        shift
      );
    }
    return out;
  }

  public ObjectNode execute(String actor, String op, ObjectNode b) {
    lock();
    var s = new Store(db, actor);
    allow(!s.role.isEmpty());
    if (s.cook()) allow(
      op.equals("recover") ||
        (op.equals("station") && str(b, "station").equals("Chaud"))
    );
    if (
      !Set.of(
        "open",
        "draft",
        "quote",
        "pay",
        "station",
        "handover",
        "lookup",
        "enroll",
        "cash",
        "close",
        "recover"
      ).contains(op)
    ) allow(s.owner());
    if (op.equals("recover")) return s.one(
      "select result from commands where key=?::uuid and actor=?",
      required(b, "key"),
      actor
    );
    boolean durable = !Set.of("staff", "lookup", "quote").contains(op);
    if (op.equals("pay")) {
      var allowed = Set.of(
        "key",
        "id",
        "token",
        "tender",
        "received",
        "confirmed",
        "version"
      );
      b.fieldNames().forEachRemaining(k ->
        check(allowed.contains(k), "Champ de paiement inattendu")
      );
    }
    if (durable) {
      var prev = s.one(
        "select json_build_object('match',request=?::jsonb and actor=?,'result',result) from commands where key=?::uuid",
        b.deepCopy().put("_op", op).toString(),
        actor,
        required(b, "key")
      );
      if (!prev.isEmpty()) {
        current(prev.path("match").asBoolean());
        return (ObjectNode) prev.get("result");
      }
    }
    ObjectNode result = obj().put("ok", true);
    switch (op) {
      case "staff" -> {
        staff(
          required(b, "login"),
          required(b, "password"),
          required(b, "role")
        );
        s.event(op, str(b, "login"), obj().put("role", str(b, "role")));
      }
      case "disable" -> {
        String user = required(b, "login");
        allow(!user.equals(actor));
        db.update("update staff set active=false where login=?", user);
        s.event(op, user, obj());
      }
      case "open" -> {
        current(s.shift == 0);
        s.shift = db.queryForObject(
          "insert into shifts(floatcash) values(?) returning id",
          Integer.class,
          number(b, "amount", 0)
        );
        s.event(op, s.shift, obj().put("amount", number(b, "amount", 0)));
      }
      case "draft" -> Sales.draft(s, b);
      case "quote", "pay" -> result = Sales.checkout(s, b, op.equals("pay"));
      case "station", "handover" -> Sales.advance(s, b, op);
      case "refund" -> Sales.refund(s, b);
      case "catalog" -> Catalog.save(s, b);
      case
        "receive",
        "transfer",
        "ingredient",
        "batch",
        "waste",
        "count",
        "adjustStock" -> new Inventory(s, true).command(op, b);
      case "rules", "enroll", "lookup", "adjust" -> result = Loyalty.command(
        s,
        op,
        b
      );
      case "cash", "close" -> Reporting.command(s, op, b);
      default -> throw new Failure(400, "Opération inconnue");
    }
    if (durable) db.update(
      "insert into commands values(?::uuid,?,?::jsonb,?::jsonb)",
      str(b, "key"),
      actor,
      b.deepCopy().put("_op", op).toString(),
      result.toString()
    );
    return result;
  }
}
