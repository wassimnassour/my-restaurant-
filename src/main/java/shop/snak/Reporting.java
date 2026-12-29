package shop.snak;

import static shop.snak.Store.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;

class Reporting {

  static ObjectNode drawer(Store s) {
    var a = s.one("select to_jsonb(t) from shifts t where id=?", s.shift);
    long expected = a.path("floatcash").asLong();
    for (String table : List.of("orders", "refunds"))
      for (String method : List.of("cash", "card")) {
        String col = table.equals("orders") ? "sale" : "body";
        long v = s.db.queryForObject(
          "select coalesce(sum((" +
            col +
            "->>'total')::bigint),0) from " +
            table +
            " where shift=? and " +
            col +
            "->>'tender'=?",
          Long.class,
          s.shift,
          method
        );
        a.put(table + method, v);
        if (method.equals("cash")) expected += table.equals("orders") ? v : -v;
      }
    long in = 0,
      out = 0;
    var movements = s.rows(
      "select body from events where action='cash' and shift=? order by seq",
      s.shift
    );
    for (var m : movements) {
      int v = m.path("amount").asInt();
      if (v > 0) in += v;
      else out -= v;
    }
    a.set("movements", movements);
    return a.put("in", in).put("out", out).put("expected", expected + in - out);
  }

  static void command(Store s, String op, ObjectNode b) {
    s.active();
    current(number(b, "shift", 1) == s.shift);
    int amount = number(b, "amount", -100000000);
    if (op.equals("cash")) {
      check(amount != 0, "Montant nul");
      s.event(
        op,
        s.shift,
        obj().put("amount", amount).put("reason", required(b, "reason"))
      );
      return;
    }
    check(amount >= 0, "Comptage négatif");
    var a = drawer(s);
    long diff = amount - a.path("expected").asLong();
    current(b.path("expected").asLong(-1) == a.path("expected").asLong());
    if (diff != 0) required(b, "reason");
    a
      .put("count", amount)
      .put("difference", diff)
      .put("reason", str(b, "reason"));
    s.db.update(
      "update shifts set closed=now(),summary=?::jsonb where id=?",
      a.toString(),
      s.shift
    );
    s.event(op, s.shift, a);
  }

  static void view(Store s, ObjectNode out, String from, String to, int shift) {
    if (s.shift > 0) out.set("drawer", drawer(s));
    if (!s.owner()) return;
    var start = LocalDate.parse(from).atStartOfDay(zone).toOffsetDateTime();
    var end = LocalDate.parse(to)
      .plusDays(1)
      .atStartOfDay(zone)
      .toOffsetDateTime();
    String filter = " >= ? and %s < ? and (?=0 or shift=?)";
    Object[] args = { start, end, shift, shift };
    var sales = s.rows(
      "select json_build_object('q',sale,'w',work) from orders where created" +
        filter.formatted("created"),
      args
    );
    var refunds = s.rows(
      "select body from refunds where created" + filter.formatted("created"),
      args
    );
    var audit = s.rows(
      "select to_jsonb(e) from events e where at" +
        filter.formatted("at") +
        " order by seq desc",
      args
    );
    out.set("audit", audit);
    out.set(
      "staff",
      s.rows(
        "select json_build_object('login',login,'role',role,'active',active) from staff order by login"
      )
    );
    out.set(
      "shifts",
      s.rows("select to_jsonb(t) from shifts t order by id desc")
    );
    long gross = 0,
      paid = 0,
      returns = 0,
      cost = 0,
      seconds = 0,
      ready = 0;
    boolean known = true,
      wasteKnown = true;
    BigDecimal waste = BigDecimal.ZERO;
    var products = obj();
    var hours = obj();
    for (var row : sales) {
      var q = row.path("q");
      var w = row.path("w");
      gross += q.path("subtotal").asLong();
      paid += q.path("total").asLong();
      known &= q.has("cost");
      cost += q.path("cost").asLong();
      var time = Instant.parse(str(q, "at"));
      String hour = time.atZone(zone).getHour() + " h";
      hours.put(hour, hours.path(hour).asInt() + 1);
      if (w.has("ready")) {
        seconds += Duration.between(
          time,
          Instant.parse(str(w, "ready"))
        ).getSeconds();
        ready++;
      }
      for (var l : q.path("lines")) {
        String name = str(l, "name");
        products.put(
          name,
          products.path(name).asLong() + l.path("qty").asLong()
        );
      }
    }
    for (var r : refunds) {
      returns += r.path("total").asLong();
      known &= r.has("value");
      cost -= r.path("value").asLong();
    }
    for (var e : audit)
      if (str(e, "action").equals("waste")) {
        wasteKnown &= e.path("body").has("value");
        waste = waste.add(e.at("/body/value").decimalValue());
      }
    var r = out
      .putObject("report")
      .put("gross", gross)
      .put("discount", gross - paid)
      .put("paid", paid)
      .put("refund", returns)
      .put("net", paid - returns)
      .put("count", sales.size())
      .put(
        "average",
        sales.isEmpty() ? 0 : Math.round((double) paid / sales.size())
      )
      .put("seconds", ready == 0 ? 0 : seconds / ready);
    r.set("products", products);
    r.set("hours", hours);
    if (known) r.put("margin", paid - returns - cost);
    if (wasteKnown) r.put("waste", Inventory.round(waste));
    r.put(
      "points",
      s.db.queryForObject(
        "select coalesce(sum(n),0) from (select sum(delta) n from points group by member having sum(delta)>0) p",
        Long.class
      )
    );
  }
}
