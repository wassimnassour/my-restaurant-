package shop.snak;

import static java.math.BigDecimal.*;
import static shop.snak.Store.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.math.*;
import java.util.*;

class Inventory {

  final Store s;
  final Map<String, JsonNode> stock = new TreeMap<>();

  Inventory(Store s, boolean lock) {
    this.s = s;
    for (var a : s.rows(
      "select to_jsonb(t) from stock t order by id" +
        (lock ? " for update" : "")
    ))
      stock.put(str(a, "id"), a);
  }

  static BigDecimal decimal(JsonNode v) {
    check(
      v != null && v.isNumber() && v.decimalValue().scale() <= 3,
      "Quantité invalide (3 décimales max.)"
    );
    return v.decimalValue();
  }

  JsonNode item(String id, BigDecimal n) {
    var a = stock.get(id);
    check(a != null, "Ingrédient inconnu • " + id);
    check(
      !str(a, "unit").equals("pc") || n.stripTrailingZeros().scale() <= 0,
      "Pièces entières requises"
    );
    return a;
  }

  static long round(BigDecimal n) {
    return n.setScale(0, RoundingMode.HALF_UP).longValueExact();
  }

  static BigDecimal divide(BigDecimal n, BigDecimal d) {
    return n.divide(d, 14, RoundingMode.HALF_UP);
  }

  void move(
    String id,
    BigDecimal kitchen,
    BigDecimal reserve,
    String kind,
    String reason,
    BigDecimal incoming
  ) {
    var a = item(id, kitchen);
    item(id, reserve);
    var k = a.path("kitchen").decimalValue();
    var r = a.path("reserve").decimalValue();
    var cost = a.path("cost").decimalValue();
    var n = kitchen.add(reserve);
    boolean known = !a.path("cost").isNull();
    check(
      k.add(kitchen).signum() >= 0 && r.add(reserve).signum() >= 0,
      "Stock insuffisant • " + str(a, "name")
    );
    var ev = obj()
      .put("kitchen", kitchen)
      .put("reserve", reserve)
      .put("reason", reason)
      .put("name", str(a, "name"))
      .put("unit", str(a, "unit"));
    if (incoming != null || Set.of("batch", "return").contains(kind)) {
      known = incoming != null && (known || k.add(r).signum() == 0);
      if (known) cost = divide(
        cost.multiply(k.add(r)).add(incoming),
        k.add(r).add(n)
      );
    } else if (known) incoming = cost.multiply(n.abs());
    if (incoming != null) ev.put("value", incoming);
    s.db.update(
      "update stock set kitchen=kitchen+?, reserve=reserve+?, cost=?,version=version+1,last_receipt=case when ? then now() else last_receipt end where id=?",
      kitchen,
      reserve,
      known ? cost : null,
      kind.equals("receive"),
      id
    );
    s.event(kind, id, ev);
  }

  void command(String op, ObjectNode b) {
    String id = required(b, "id");
    if (op.equals("ingredient")) {
      var low = decimal(b.get("low"));
      check(
        low.signum() >= 0 &&
          (!str(b, "unit").equals("pc") ||
            low.stripTrailingZeros().scale() <= 0),
        "Seuil invalide"
      );
      if (stock.containsKey(id)) current(
        s.db.update(
            "update stock set name=?,low=?,version=version+1 where id=? and version=? and unit=?",
            required(b, "name"),
            low,
            id,
            number(b, "version", 0),
            required(b, "unit")
          ) ==
          1
      );
      else {
        check(id.matches("[a-z0-9_-]+"), "Code invalide");
        s.db.update(
          "insert into stock(id,name,unit,kitchen,reserve,low) values(?,?,?,0,0,?)",
          id,
          required(b, "name"),
          required(b, "unit"),
          low
        );
      }
      s.event(op, id, b);
      return;
    }
    var n = decimal(b.get("qty"));
    var reason = required(b, "reason");
    var a = item(id, n);
    boolean reserve = b.path("reserve").asBoolean();
    if (op.equals("count")) {
      current(number(b, "version", 0) == a.get("version").asInt());
      check(n.signum() >= 0, "Comptage négatif");
      n = n.subtract(a.path(reserve ? "reserve" : "kitchen").decimalValue());
    } else if (op.equals("adjustStock")) check(
      n.signum() != 0,
      "Quantité nulle"
    );
    else check(n.signum() > 0, "Quantité positive requise");
    switch (op) {
      case "receive" -> {
        var unit = required(b, "unit");
        if (
          (unit.equals("kg") && str(a, "unit").equals("g")) ||
          (unit.equals("L") && str(a, "unit").equals("ml"))
        ) n = n.multiply(valueOf(1000));
        else check(unit.equals(str(a, "unit")), "Unité incompatible");
        move(id, ZERO, n, op, reason, valueOf(number(b, "amount", 0)));
      }
      case "transfer" -> {
        if (!reserve) n = n.negate();
        move(id, n, n.negate(), op, reason, null);
      }
      case "batch" -> {
        var inputs = b.path("inputs");
        check(
          inputs.isObject() && !inputs.isEmpty() && !inputs.has(id),
          "Recette de production invalide"
        );
        BigDecimal total = ZERO;
        boolean known = true;
        for (var e : inputs.properties()) {
          var qty = decimal(e.getValue());
          check(qty.signum() > 0, "Quantité positive requise");
          var input = item(e.getKey(), qty);
          known &= !input.path("cost").isNull();
          total = total.add(input.path("cost").decimalValue().multiply(qty));
          move(e.getKey(), qty.negate(), ZERO, "input", reason, null);
        }
        move(id, n, ZERO, op, reason, known ? total : null);
      }
      default -> {
        if (op.equals("waste")) n = n.negate();
        move(id, reserve ? ZERO : n, reserve ? n : ZERO, op, reason, null);
      }
    }
  }

  void sale(ObjectNode q, boolean post) {
    var use = obj();
    for (var l : q.path("lines"))
      Catalog.add(use, l.path("recipe"), l.path("qty").asInt());
    var snapshot = q.putObject("use");
    BigDecimal total = ZERO;
    boolean known = true;
    for (var e : use.properties()) {
      String id = e.getKey();
      var n = decimal(e.getValue());
      var a = item(id, n);
      var shortage = n.subtract(a.get("kitchen").decimalValue());
      check(
        shortage.signum() <= 0,
        "Il manque " +
          shortage.stripTrailingZeros().toPlainString() +
          " " +
          str(a, "unit") +
          " • " +
          str(a, "name")
      );
      var u = snapshot
        .putObject(id)
        .put("qty", n)
        .put("name", str(a, "name"))
        .put("unit", str(a, "unit"));
      u.set("cost", a.get("cost"));
      known &= !a.path("cost").isNull();
      total = total.add(n.multiply(a.path("cost").decimalValue()));
      if (post) move(id, n.negate(), ZERO, "sale", str(q, "id"), null);
    }
    if (known) q.put("cost", round(total));
  }

  void reverse(JsonNode q, ObjectNode b, ObjectNode r) {
    var ret = b.path("returns");
    BigDecimal total = ZERO;
    boolean known = true;
    check(ret.isObject(), "Confirmez les quantités inutilisées");
    for (var e : ret.properties())
      check(q.path("use").has(e.getKey()), "Retour invalide");
    for (var e : q.path("use").properties()) {
      var u = e.getValue();
      String id = e.getKey();
      var n = ret.has(id) ? decimal(ret.get(id)) : ZERO;
      var loss = u.path("qty").decimalValue().subtract(n);
      check(
        n.signum() >= 0 && loss.signum() >= 0,
        "Retour supérieur à la consommation ou négatif"
      );
      if (n.signum() > 0) {
        var value = n.multiply(u.path("cost").decimalValue());
        known &= !u.path("cost").isNull();
        total = total.add(value);
        move(
          id,
          n,
          ZERO,
          "return",
          str(q, "id"),
          u.path("cost").isNull() ? null : value
        );
      }
      if (loss.signum() > 0) s.event(
        "loss",
        id,
        obj()
          .put("qty", loss)
          .put("reason", str(q, "id"))
          .set("cost", u.get("cost"))
      );
    }
    r.set("returns", ret);
    if (known) r.put("value", round(total));
  }
}
