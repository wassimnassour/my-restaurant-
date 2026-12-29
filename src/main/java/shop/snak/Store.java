package shop.snak;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;

class Store {

  static final ObjectMapper mapper = new ObjectMapper().enable(
    DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS
  );

  static ObjectNode obj() {
    return mapper.createObjectNode();
  }

  static ArrayNode arr() {
    return mapper.createArrayNode();
  }

  static ObjectNode parse(String s) {
    try {
      return (ObjectNode) mapper.readTree(s);
    } catch (Exception e) {
      throw new IllegalArgumentException(e);
    }
  }

  static String str(JsonNode n, String k) {
    return n.path(k).asText("").trim();
  }

  static String required(JsonNode n, String k) {
    String v = str(n, k);
    check(
      !v.isBlank() && v.length() <= 200,
      "Champ obligatoire ou trop long • " + k
    );
    return v;
  }

  static int number(JsonNode n, String k, int min) {
    var v = n.path(k);
    check(
      v.isIntegralNumber() &&
        v.canConvertToInt() &&
        v.asInt() >= min &&
        v.asInt() <= 100000000,
      "Valeur invalide • " + k
    );
    return v.asInt();
  }

  static class Failure extends RuntimeException {

    int status;

    Failure(int s, String m) {
      super(m);
      status = s;
    }
  }

  static void check(boolean ok, String m) {
    if (!ok) throw new Failure(422, m);
  }

  static void allow(boolean ok) {
    if (!ok) throw new Failure(403, "Accès refusé");
  }

  static void current(boolean ok) {
    if (!ok) throw new Failure(
      409,
      "Modification détectée. Actualisez et vérifiez avant de continuer."
    );
  }

  static final ZoneId zone = ZoneId.of("Africa/Casablanca");
  final JdbcTemplate db;
  String actor, role;
  int shift;
  ObjectNode shop;

  Store(JdbcTemplate db, String actor) {
    this.db = db;
    this.actor = actor;
    shop = one("select data from shop where id=1");
    role = one(
      "select json_build_object('role',role) from staff where login=? and active",
      actor
    )
      .path("role")
      .asText("");
    shift = one(
      "select json_build_object('id',id) from shifts where closed is null"
    )
      .path("id")
      .asInt();
  }

  boolean owner() {
    return role.equals("OWNER");
  }

  boolean cook() {
    return role.equals("COOK");
  }

  void active() {
    check(shift > 0, "Ouvrez la caisse");
  }

  ArrayNode rows(String sql, Object... args) {
    var result = arr();
    db.query(
      sql,
      (org.springframework.jdbc.core.RowCallbackHandler) rs ->
        result.add(parse(rs.getString(1))),
      args
    );
    return result;
  }

  ObjectNode one(String sql, Object... args) {
    var a = rows(sql, args);
    return a.isEmpty() ? obj() : (ObjectNode) a.get(0);
  }

  void event(String action, Object target, JsonNode data) {
    db.update(
      "insert into events(actor,action,target,shift,body) values(?,?,?,nullif(?,0),?::jsonb)",
      actor,
      action,
      target.toString(),
      shift,
      data.toString()
    );
  }

  void saveShop() {
    db.update("update shop set data=?::jsonb", shop.toString());
  }
}
