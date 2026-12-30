package shop.snak;

import static org.junit.jupiter.api.Assertions.*;
import static shop.snak.Store.*;

import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;

@SpringBootTest(properties = "demo=true")
class ServiceTest {

  static PostgreSQLContainer<?> pg = new PostgreSQLContainer<>(
    "postgres:17-alpine"
  );

  @DynamicPropertySource
  static void props(DynamicPropertyRegistry r) {
    pg.start();
    r.add("spring.datasource.url", pg::getJdbcUrl);
    r.add("spring.datasource.username", pg::getUsername);
    r.add("spring.datasource.password", pg::getPassword);
  }

  @Autowired
  Service service;

  @Autowired
  org.springframework.jdbc.core.JdbcTemplate db;

  @BeforeEach
  void reset() {
    db.execute(
      "truncate points,members,stock,events,commands,refunds,orders,drafts,shifts cascade"
    );
    var s = new Store(db, "patron");
    s.shop.put("threshold", 200).put("discount", 1000).put("minimum", 3000).put("rate", 1).remove("percent");
    Demo.load(s);
    s.saveShop();
    call("open", obj().put("amount", 20000));
  }

  ObjectNode call(String op, ObjectNode b) {
    if (!b.has("key")) b.put("key", UUID.randomUUID().toString());
    return service.execute("patron", op, b);
  }

  ObjectNode basket(String... ids) {
    var d = obj()
      .put("id", UUID.randomUUID().toString())
      .put("channel", "Terrasse")
      .put("version", 0);
    var lines = d.putArray("lines");
    for (String id : ids) lines.add(obj().put("id", id).put("qty", 1));
    return d;
  }

  ObjectNode quote(ObjectNode d) {
    call("draft", d);
    d.remove("key");
    return call("quote", d.put("version", 1))
      .retain("id", "version", "token")
      .put("received", 10000)
      .put("tender", "cash");
  }

  ObjectNode view() {
    return service.state("patron", "", "", 0);
  }

  @Test
  void serviceFlow() {
    var b = quote(basket("taco", "water")).put("received", 5000);
    var q = call("pay", b);
    assertEquals(1500, q.get("change").asInt());
    assertTrue(
      db.queryForObject(
        "select ?::jsonb=?::jsonb",
        Boolean.class,
        q.toString(),
        call("pay", b).toString()
      )
    );
    assertEquals(1, view().path("board").size());
    var w = obj().put("id", str(q, "id"));
    assertThrows(Failure.class, () -> call("handover", w.put("version", 0)));
    for (int i = 0; i < 4; i++) call(
      "station",
      obj()
        .put("id", str(q, "id"))
        .put("version", i)
        .put("station", i < 2 ? "Chaud" : "Comptoir")
    );
    call("handover", w.put("version", 4));
    assertTrue(view().path("board").isEmpty());
    for (String op : List.of("refund", "lookup", "reports"))
      assertThrows(Failure.class, () -> service.execute("chef", op, obj()));
  }

  int balance(String id) {
    return db.queryForObject(
      "select kitchen from stock where id=?",
      Integer.class,
      id
    );
  }

  void race(ObjectNode a, ObjectNode b) throws Exception {
    try (var pool = java.util.concurrent.Executors.newFixedThreadPool(2)) {
      var tasks = List.of(a, b)
        .stream()
        .map(x ->
          pool.submit(() -> {
            try {
              call("pay", x);
              return 1;
            } catch (Failure e) {
              return 0;
            }
          })
        )
        .toList();
      assertEquals(1, tasks.get(0).get() + tasks.get(1).get());
    }
  }

  @Test
  void shortage() throws Exception {
    db.update("update stock set kitchen=150 where id='chicken'");
    assertThrows(Failure.class, () -> quote(basket("taco", "taco")));
    race(quote(basket("taco")), quote(basket("taco")));
    assertEquals(0, balance("chicken"));
    call(
      "transfer",
      obj()
        .put("id", "chicken")
        .put("qty", 300)
        .put("reason", "service")
        .put("reserve", true)
    );
    assertEquals(2, view().at("/shop/menu/0/left").asInt());
  }

  @Test
  void rollback() {
    var b = quote(basket("taco"));
    db.execute("alter table orders add constraint injected check(num<0)");
    try {
      assertThrows(
        org.springframework.dao.DataIntegrityViolationException.class,
        () -> call("pay", b)
      );
      assertEquals(3000, balance("chicken"));
      assertTrue(view().path("board").isEmpty());
    } finally {
      db.execute("alter table orders drop constraint injected");
    }
  }

  @Test
  void production() {
    var b = obj().put("id", "bun").put("qty", 10).put("reason", "test");
    b.putObject("inputs").put("flour", 1000);
    call("batch", b);
    var q = call("pay", quote(basket("burger")));
    assertEquals(9, balance("bun"));
    assertEquals(4000, balance("flour"));
    assertEquals(200, q.at("/use/bun/cost").asInt());
    var menu = (ObjectNode) view().get("shop");
    ((ObjectNode) menu.at("/menu/1/recipe")).put("bun", 2);
    call("catalog", menu);
    assertEquals(1, view().at("/tickets/0/sale/use/bun/qty").asInt());
  }

  @Test
  void severalExtrasScaleWithQuantityAndStayOnTheirOwnLine() {
    var d = basket("taco", "taco");
    var first = (ObjectNode) d.at("/lines/0");
    first.put("qty", 2);
    first
      .putArray("options")
      .add("Fromage")
      .add("Extra sauce")
      .add("Extra frites");
    var sale = call("pay", quote(d).put("received", 11000));
    assertEquals(10800, sale.path("total").asInt());
    assertEquals(3900, sale.at("/lines/0/price").asInt());
    assertEquals(3000, sale.at("/lines/1/price").asInt());
    assertEquals(28, balance("cheese"));
    assertEquals(900, balance("sauce"));
    assertEquals(1600, balance("fries"));
    assertEquals(
      sale.at("/lines/0/options"),
      view().at("/board/0/lines/0/options")
    );
    assertTrue(view().at("/board/0/lines/1/options").isEmpty());
  }

  @Test
  void demoMigrationKeepsOwnerEditsAndSkipsProduction() throws Exception {
    var shop = new Store(db, "patron");
    var expected = shop.shop.at("/menu/0/groups").deepCopy();
    for (int index : List.of(0, 1)) {
      var group = (ObjectNode) shop.shop.at("/menu/" + index + "/groups/0");
      group.put("max", 1);
      var choices = (ArrayNode) group.get("choices");
      choices.remove(2);
      choices.remove(1);
    }
    ((ObjectNode) shop.shop.at("/menu/0")).put("price", 3150);
    ((ObjectNode) shop.shop.at("/menu/1/groups/0/choices/0")).put("price", 450);
    shop.saveShop();
    var migration = new org.springframework.core.io.ClassPathResource(
      "db/migration/V5__demo_extras.sql"
    ).getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
    assertEquals(0, db.update(migration.replace("${snakDemo}", "false")));
    String demoSql = migration.replace("${snakDemo}", "true");
    assertEquals(1, db.update(demoSql));
    assertEquals(0, db.update(demoSql));
    var next = new Store(db, "patron").shop;
    assertEquals(expected, next.at("/menu/0/groups"));
    assertEquals(3150, next.at("/menu/0/price").asInt());
    assertEquals(shop.shop.at("/menu/1"), next.at("/menu/1"));
    assertEquals(
      shop.shop.path("version").asInt() + 1,
      next.path("version").asInt()
    );
  }

  @Test
  void options() {
    var d = basket("taco", "taco");
    ((ObjectNode) d.at("/lines/0")).putArray("options").add("Fromage");
    var b = quote(d);
    var menu = (ObjectNode) view().get("shop");
    ((ObjectNode) menu.at("/menu/0")).put("price", 3100);
    call("catalog", menu);
    assertThrows(Failure.class, () -> call("pay", b));
    ((ObjectNode) menu.at("/menu/0")).put("price", 3000);
    call(
      "catalog",
      menu
        .put("version", menu.path("version").asInt() + 1)
        .put("key", UUID.randomUUID().toString())
    );
    assertEquals(6300, call("pay", b).path("total").asInt());
    assertEquals(29, balance("cheese"));
  }

  String member(String code) {
    return str(call("lookup", obj().put("query", code)), "id");
  }

  long points(String id) {
    return Loyalty.balance(new Store(db, "patron"), id);
  }

  ObjectNode refund(ObjectNode q, boolean full) {
    var b = obj().put("id", str(q, "id")).put("reason", "test");
    var r = b.putObject("returns");
    if (full) for (var e : q.path("use").properties())
      r.set(e.getKey(), e.getValue().get("qty"));
    return b;
  }

  @Test
  void phoneAndPercentage() {
    var member = call("enroll", obj().put("phone", "0612345678").put("consent", true));
    String id = str(member, "id");
    var found = service.execute("caisse", "lookup", obj().put("query", "+212 612 345 678"));
    assertEquals(id, str(found, "id"));
    assertFalse(found.has("code"));
    assertTrue(str(found, "phone").endsWith("78"));
    var rule = obj().put("version", view().at("/shop/version").asInt())
      .put("rate", 1).put("threshold", 500).put("minimum", 3000)
      .put("discount", 1000).put("percent", 101);
    assertThrows(Failure.class, () -> call("rules", rule));
    rule.remove("key");
    call("rules", rule.put("percent", 50));
    call("adjust", obj().put("id", id).put("delta", 499).put("reason", "test"));
    assertThrows(Failure.class, () -> quote(basket("taco", "water").put("member", id).put("redeem", true)));
    call("adjust", obj().put("id", id).put("delta", 1).put("reason", "test"));
    var q = call("pay", quote(basket("taco", "water").put("member", id).put("redeem", true)));
    assertEquals(1750, q.path("total").asInt());
    assertEquals(1750, q.path("discount").asInt());
    assertEquals(500, q.path("spend").asInt());
    assertEquals(17, points(id));
    call("refund", refund(q, true));
    assertEquals(500, points(id));
  }

  @Test
  void redeem() throws Exception {
    String id = member("S200");
    race(
      quote(basket("taco", "water").put("member", id).put("redeem", true)),
      quote(basket("taco", "water").put("member", id).put("redeem", true))
    );
    assertEquals(25, points(id));
    var q = (ObjectNode) view().at("/tickets/0/sale");
    assertEquals(2500, q.path("total").asInt());
    var b = refund(q, true);
    call("refund", b);
    call("refund", b);
    assertEquals(200, points(id));
    assertThrows(Failure.class, () -> call("refund", refund(q, true)));
  }

  @Test
  void reversal() {
    String id = member("S000");
    for (boolean full : List.of(true, false)) {
      var q = call("pay", quote(basket("taco", "water").put("member", id)));
      assertEquals(35, points(id));
      assertArrayEquals(
        new int[] { 2850, 19, 1920, 980, 49, 11 },
        java.util.stream.Stream.of(
          "chicken",
          "wrap",
          "fries",
          "sauce",
          "paper",
          "water"
        )
          .mapToInt(this::balance)
          .toArray()
      );
      if (!full) call(
        "station",
        obj().put("id", str(q, "id")).put("version", 0).put("station", "Chaud")
      );
      call("refund", refund(q, full));
      assertEquals(0, points(id));
      assertEquals(full ? 3000 : 2850, balance("chicken"));
    }
    assertEquals(
      6,
      db.queryForObject(
        "select count(*) from events where action='loss'",
        Integer.class
      )
    );
  }

  @Test
  void phone() {
    assertEquals("0612345678", Loyalty.normalize("+212 612345678"));
  }

  @Test
  void closing() {
    var a = call("pay", quote(basket("taco")));
    var b = call("pay", quote(basket("taco", "water", "water")));
    call(
      "pay",
      quote(basket("taco", "water"))
        .put("tender", "card")
        .put("confirmed", true)
    );
    int shift = view().path("shift").asInt();
    call(
      "cash",
      obj().put("shift", shift).put("amount", -1500).put("reason", "test")
    );
    call("refund", refund(a, true));
    assertEquals(22500, view().at("/drawer/expected").asInt());
    var close = obj()
      .put("amount", 22000)
      .put("shift", shift)
      .put("expected", 22500);
    assertThrows(Failure.class, () -> call("close", close));
    call("close", close.put("reason", "test"));
    assertEquals(-500, view().at("/shifts/0/summary/difference").asInt());
    call("open", obj().put("amount", 10000));
    call("refund", refund(b, true));
    assertEquals(22500, view().at("/shifts/1/summary/expected").asInt());
    assertEquals(
      7500,
      service.state("patron", "", "", shift).at("/report/net").asInt()
    );
  }
  @Test void localMidnight() {
    var midnight=java.time.LocalDate.of(2026,12,29).atStartOfDay(zone).toInstant();
    assertEquals("2026-12-28",Sales.businessDay(midnight.minusSeconds(1)).toString());
    assertEquals("2026-12-29",Sales.businessDay(midnight).toString());
    assertEquals(1,call("pay",quote(basket("water"))).path("num").asInt());
    assertEquals(2,call("pay",quote(basket("water"))).path("num").asInt());
  }
  @Test void validationAndReplay() {
    var b=quote(basket("water")).put("received",1);
    assertEquals("Espèces insuffisantes",assertThrows(Failure.class,()->call("pay",b)).getMessage());
    call("pay",b.put("received",500));
    assertThrows(Failure.class,()->call("pay",b.put("received",600)));
    assertThrows(Failure.class,()->call("pay",b.put("key",UUID.randomUUID().toString())));
    assertEquals(11,balance("water"));
  }
}
