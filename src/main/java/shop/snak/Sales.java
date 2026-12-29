package shop.snak;

import static shop.snak.Store.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.time.*;
import java.util.*;

class Sales {

  static LocalDate businessDay(Instant at) {
    return at.atZone(zone).toLocalDate();
  }

  static void draft(Store s, ObjectNode b) {
    String id = required(b, "id");
    int v = number(b, "version", 0);
    check(
      b.path("lines").isArray() && b.path("lines").size() <= 100,
      "Panier invalide"
    );
    check(
      str(b, "name").length() <= 80 && str(b, "table").length() <= 12,
      "Nom ou table trop long"
    );
    var body = b
      .deepCopy()
      .retain(
        "id",
        "name",
        "lines",
        "channel",
        "table",
        "member",
        "label",
        "proof",
        "redeem"
      )
      .put("version", v + 1);
    body.remove("key");
    if (v == 0) current(
      s.db.update(
          "insert into drafts values(?::uuid,1,?::jsonb,false) on conflict do nothing",
          id,
          body.toString()
        ) ==
        1
    );
    else current(
      s.db.update(
          "update drafts set body=?::jsonb,version=version+1 where id=?::uuid and version=? and not sold",
          body.toString(),
          id,
          v
        ) ==
        1
    );
  }

  static ObjectNode checkout(Store s, ObjectNode b, boolean pay) {
    s.active();
    String id = required(b, "id");
    var d = s.one(
      "select body from drafts where id=?::uuid and not sold for update",
      id
    );
    current(!d.isEmpty() && number(d, "version", 1) == number(b, "version", 1));
    check(!d.path("lines").isEmpty(), "Panier vide");
    var q = obj()
      .put("id", id)
      .put("version", d.path("version").asInt())
      .put("shop", s.shop.path("name").asText())
      .put("channel", required(d, "channel"))
      .put("table", str(d, "table"))
      .put("shift", s.shift);
    check(
      Set.of("Terrasse", "À emporter").contains(str(q, "channel")),
      "Service invalide"
    );
    var lines = q.putArray("lines");
    var work = obj().put("version", 0);
    int sum = 0;
    for (var line : d.path("lines")) {
      check(str(line, "note").length() <= 200, "Note trop longue");
      var p = product(s, required(line, "id"));
      int count = number(line, "qty", 1);
      check(count <= 99, "Quantité excessive");
      var l = Catalog.line(s, p, line)
        .put("qty", count)
        .put("note", str(line, "note"));
      lines.add(l);
      sum = Math.addExact(
        sum,
        Math.multiplyExact(count, number(l, "price", 0))
      );
      for (var station : l.path("stations")) work.put(station.asText(), 0);
    }
    q.put("subtotal", sum).put("total", sum).put("discount", 0);
    Loyalty.quote(s, d, q);
    var inventory = new Inventory(s, true);
    inventory.sale(q, false);
    var token = UUID.nameUUIDFromBytes(
      q.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)
    ).toString();
    if (!pay) return visible(q.put("token", token), s);
    current(token.equals(str(b, "token")));
    var tender = required(b, "tender");
    int total = q.path("total").asInt();
    check(
      tender.equals("cash") ||
        (tender.equals("card") && b.path("confirmed").asBoolean()),
      "Confirmez le paiement carte"
    );
    int received = tender.equals("card") ? total : number(b, "received", 0);
    check(received >= total, "Espèces insuffisantes");
    q
      .put("received", received)
      .put("change", received - total)
      .put("tender", tender);
    var now = Instant.now();
    var day = businessDay(now);
    int num = s.db.queryForObject(
      "select coalesce(max(num),0)+1 from orders where day=?",
      Integer.class,
      day
    );
    q.put("num", num).put("at", now.toString());
    inventory.sale(q, true);
    Loyalty.apply(s, q, false);
    s.db.update(
      "insert into orders(id,day,num,shift,sale,work,created) values(?::uuid,?,?,?,?::jsonb,?::jsonb,?)",
      id,
      day,
      num,
      s.shift,
      q.toString(),
      work.toString(),
      now.atOffset(ZoneOffset.UTC)
    );
    s.db.update("update drafts set sold=true where id=?::uuid", id);
    s.event("pay", id, obj().put("total", total).put("tender", tender));
    return visible(q, s);
  }

  static ObjectNode visible(ObjectNode q, Store s) {
    if (!s.owner()) q.remove(List.of("cost", "use"));
    return q;
  }

  static ObjectNode product(Store s, String id) {
    for (var p : s.shop.path("menu"))
      if (
        str(p, "id").equals(id) && !p.path("paused").asBoolean()
      ) return (ObjectNode) p;
    throw new Failure(409, "Produit indisponible. Modifiez le panier.");
  }

  static boolean ready(JsonNode w) {
    return w.path("Chaud").asInt(2) == 2 && w.path("Comptoir").asInt(2) == 2;
  }

  static void advance(Store s, ObjectNode b, String op) {
    var id = required(b, "id");
    var w = s.one("select work from orders where id=?::uuid for update", id);
    current(
      !w.isEmpty() &&
        !w.has("done") &&
        !w.has("cancel") &&
        number(b, "version", 0) == w.path("version").asInt()
    );
    if (op.equals("handover")) {
      check(ready(w), "Préparation en attente");
      w.put("done", Instant.now().toString());
    } else {
      var k = required(b, "station");
      check(
        Set.of("Chaud", "Comptoir").contains(k) &&
          w.has(k) &&
          w.path(k).asInt() < 2,
        "Poste invalide"
      );
      w.put(k, w.get(k).asInt() + 1);
      if (ready(w)) w.put("ready", Instant.now().toString());
    }
    w.put("version", w.path("version").asInt() + 1);
    s.db.update(
      "update orders set work=?::jsonb where id=?::uuid",
      w.toString(),
      id
    );
    s.event(op, id, w);
  }

  static void refund(Store s, ObjectNode b) {
    s.active();
    var id = required(b, "id");
    var reason = required(b, "reason");
    var t = s.one(
      "select json_build_object('sale',sale,'work',work) from orders where id=?::uuid and not exists(select from refunds where id=orders.id) for update",
      id
    );
    current(!t.isEmpty());
    var q = t.path("sale");
    check(
      !str(q, "tender").equals("card") || b.path("confirmed").asBoolean(),
      "Confirmez l’annulation carte"
    );
    var r = obj()
      .put("reason", reason)
      .put("total", q.get("total").asInt())
      .put("tender", str(q, "tender"));
    Loyalty.apply(s, q, true);
    new Inventory(s, true).reverse(q, b, r);
    s.db.update(
      "insert into refunds(id,shift,body) values(?::uuid,?,?::jsonb)",
      id,
      s.shift,
      r.toString()
    );
    s.db.update(
      "update orders set work=work||'{\"cancel\":true}'::jsonb where id=?::uuid and not jsonb_exists(work,'done')",
      id
    );
    s.event("refund", id, r);
  }

  static void board(Store s, ObjectNode out, String from, String to) {
    var board = arr();
    var history = arr();
    for (var t : s.rows(
      "select json_build_object('sale',sale,'work',work,'refund',r.body,'day',day) from orders o left join refunds r using(id) where (not jsonb_exists(work,'done') and r.id is null) or (? and day between ?::date and ?::date) order by o.created,num",
      !s.cook(),
      from,
      to
    )) {
      var q = (ObjectNode) t.get("sale");
      var w = t.path("work");
      if (
        !s.cook() &&
        str(t, "day").compareTo(from) >= 0 &&
        str(t, "day").compareTo(to) <= 0
      ) {
        visible(q, s);
        history.add(t);
      }
      if (w.has("done") || !t.path("refund").isNull()) continue;
      var item = q
        .deepCopy()
        .retain("id", "num", "at", "channel", "table", "lines");
      for (var l : item.path("lines"))
        ((ObjectNode) l).retain(
          "name",
          "qty",
          "note",
          "stations",
          "options",
          "parts"
        );
      item.set("work", w);
      board.add(item);
    }
    out.set("board", board);
    if (!s.cook()) out.set("tickets", history);
  }
}
