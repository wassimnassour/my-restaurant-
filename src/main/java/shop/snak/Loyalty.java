package shop.snak;

import static shop.snak.Store.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

class Loyalty {

  static String normalize(String value) {
    String p = value
      .replaceAll("[ .()-]", "")
      .replaceFirst("^(\\+212|00212|212)", "0");
    check(p.matches("0[567][0-9]{8}"), "Numéro marocain invalide");
    return p;
  }

  static void post(
    Store s,
    String member,
    String ticket,
    String kind,
    long delta,
    String reason
  ) {
    s.db.update(
      "insert into points(member,ticket,actor,kind,delta,reason) values(?::uuid,?::uuid,?,?,?,?)",
      member,
      ticket,
      s.actor,
      kind,
      delta,
      reason
    );
    s.event(
      kind,
      member,
      obj().put("delta", delta).put("reason", reason).put("ticket", ticket)
    );
  }

  static long balance(Store s, String id) {
    return s.db.queryForObject(
      "select coalesce(sum(delta),0) from points where member=?::uuid",
      Long.class,
      id
    );
  }

  static ObjectNode command(Store s, String op, ObjectNode b) {
    if (op.equals("rules")) {
      current(number(b, "version", 0) == s.shop.path("version").asInt());
      for (String k : List.of("rate", "threshold", "minimum", "discount"))
        s.shop.put(k, number(b, k, 1));
      int percent = b.has("percent") ? number(b, "percent", 0) : 0;
      check(percent <= 100, "Pourcentage supérieur à 100");
      s.shop.put("percent", percent);
      s.shop.put("version", number(b, "version", 0) + 1);
      s.saveShop();
      s.event(op, "shop", s.shop.deepCopy().without("menu"));
      return obj().put("ok", true);
    }
    if (op.equals("adjust")) {
      int delta = number(b, "delta", -100000000);
      check(delta != 0, "Ajustement nul");
      post(s, required(b, "id"), null, "ADJUST", delta, required(b, "reason"));
      return obj().put("ok", true);
    }
    String query;
    if (op.equals("enroll")) {
      check(b.path("consent").asBoolean(), "Accord du client requis");
      query =
        "S" +
        UUID.randomUUID()
          .toString()
          .substring(0, 13)
          .replace("-", "")
          .toUpperCase();
      s.db.update(
        "insert into members(name,phone,code) values(?,?,?)",
        str(b, "name"),
        str(b, "phone").isEmpty() ? null : normalize(str(b, "phone")),
        query
      );
    } else query = required(b, "query").toUpperCase();
    boolean code = query.startsWith("S");
    var m = s.one(
      "select json_build_object('id',id,'name',name,'code',code,'phone',right(phone,2)) from members where " +
        (code ? "code" : "phone") +
        "=?",
      code ? query : normalize(query)
    );
    check(!m.isEmpty(), "Membre introuvable");
    if (!code && !s.owner()) m.remove("code");
    String id = str(m, "id");
    m
      .put("balance", balance(s, id))
      .put(
        "phone",
        m.path("phone").isNull() ? "" : "••••••••" + str(m, "phone")
      );
    m.set(
      "ledger",
      s.rows(
        "select to_jsonb(p) from points p where member=?::uuid order by seq desc",
        id
      )
    );
    return m;
  }

  static void quote(Store s, JsonNode d, ObjectNode q) {
    String id = str(d, "member");
    if (id.isEmpty()) {
      check(!d.path("redeem").asBoolean(), "Membre requis");
      return;
    }
    var m = s.one(
      "select json_build_object('code',code) from members where id=?::uuid for update",
      id
    );
    check(!m.isEmpty(), "Membre introuvable");
    var rules = s.shop
      .deepCopy()
      .retain("rate", "minimum", "discount", "threshold", "percent");
    q.set("rules", rules);
    int due = q.path("total").asInt(),
      spend = 0;
    long old = balance(s, id);
    if (d.path("redeem").asBoolean()) {
      allow(s.owner() || str(m, "code").equals(str(d, "proof")));
      spend = number(rules, "threshold", 1);
      check(old >= spend, "Solde insuffisant");
      int percent = rules.path("percent").asInt();
      int discount = percent > 0
        ? Math.toIntExact(((long) due * percent + 50) / 100)
        : number(rules, "discount", 1);
      check(discount > 0, "Remise inférieure à un centime");
      check(
        due >= number(rules, "minimum", 1) && due >= discount,
        "Montant minimum non atteint"
      );
      due -= discount;
      q.put("discount", discount);
    }
    long earn = (long) (due / 100) * number(rules, "rate", 1);
    q
      .put("member", id)
      .put("total", due)
      .put("earn", earn)
      .put("spend", spend)
      .put("balance", old - spend + earn);
  }

  static void apply(Store s, JsonNode q, boolean reverse) {
    if (!q.has("member")) return;
    String id = str(q, "member"),
      ticket = str(q, "id");
    long earn = q.get("earn").asLong(),
      spent = q.get("spend").asLong();
    if (reverse) post(s, id, ticket, "REVERSAL", spent - earn, "Remboursement");
    else {
      if (spent > 0) post(s, id, ticket, "REDEEM", -spent, "Récompense");
      post(s, id, ticket, "EARN", earn, "Achat");
    }
  }
}
