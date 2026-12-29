package shop.snak;

import static org.junit.jupiter.api.Assertions.*;
import static shop.snak.Store.*;

import com.fasterxml.jackson.databind.node.*;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

@SpringBootTest(properties = "demo=true")
class ExpandedMenuTest {

  @DynamicPropertySource
  static void props(DynamicPropertyRegistry r) {
    ServiceTest.props(r);
  }

  @Autowired
  Service service;

  @Autowired
  JdbcTemplate db;

  Store store;

  @BeforeEach
  void reset() {
    db.execute(
      "truncate points,members,stock,events,commands,refunds,orders,drafts,shifts cascade"
    );
    store = new Store(db, "patron");
    store.shop.remove("expandedDemo");
    Demo.load(store);
    store.saveShop();
  }

  ObjectNode call(String op, ObjectNode b) {
    return service.execute(
      "patron",
      op,
      b.deepCopy().put("key", UUID.randomUUID().toString())
    );
  }

  ObjectNode order(String id, String... options) {
    var draft = obj()
      .put("channel", "À emporter")
      .put("version", 0)
      .put("id", UUID.randomUUID().toString());
    var l = draft.putArray("lines").addObject().put("id", id).put("qty", 1);
    var a = l.putArray("options");
    for (String o : options) a.add(o);
    call("draft", draft);
    var q = call("quote", draft.put("version", 1));
    return call(
      "pay",
      q
        .retain("id", "version", "token")
        .put("tender", "cash")
        .put("received", 10000)
    );
  }

  @Test
  void menuAndProduction() {
    MenuExpansion.upgrade(store);
    MenuExpansion.upgrade(store);
    assertEquals(22, store.shop.path("menu").size());
    assertEquals(
      10,
      db.queryForObject(
        "select kitchen from stock where id='bun'",
        Integer.class
      )
    );
    assertEquals(
      4000,
      db.queryForObject(
        "select kitchen from stock where id='flour'",
        Integer.class
      )
    );
    call("open", obj().put("amount", 20000));
    var q = order("burger_crispy", "Algérienne", "Biggy", "Double cheddar");
    assertEquals(4000, q.path("total").asInt());
    assertEquals(125, q.at("/use/chicken/qty").asInt());
    assertEquals(25, q.at("/use/breading/qty").asInt());
    assertEquals(2, q.at("/use/cheese/qty").asInt());
    assertEquals(20, q.at("/use/algerienne/qty").asInt());
    assertEquals(20, q.at("/use/biggy/qty").asInt());
    assertFalse(q.path("use").has("sauce"));
    q = order("taco_mix", "Sans sauce", "Sans fromage");
    assertEquals(75, q.at("/use/beef/qty").asInt());
    assertEquals(75, q.at("/use/chicken/qty").asInt());
    assertFalse(q.path("use").has("sauce"));
    assertFalse(q.path("use").has("cheese"));
    q = order("coca_zero", "Température ambiante");
    assertEquals(1, q.at("/use/coca_zero/qty").asInt());
    assertTrue(q.at("/lines/0/name").asText().contains("33 cl"));
    assertThrows(Failure.class, () -> order("taco", "Sans sauce", "Biggy"));
    assertThrows(Failure.class, () ->
      order("burger", "Sans sauce", "Extra sauce")
    );
    assertThrows(Failure.class, () ->
      order("taco", "Barbecue", "Biggy", "Samouraï")
    );
    assertThrows(Failure.class, () -> order("taco", "Fromage", "Sans fromage"));
  }

  @Test
  void ownerChangesPreserved() {
    ((ObjectNode) store.shop.at("/menu/0")).put("price", 3150);
    ((ObjectNode) store.shop.at("/menu/1/groups/0/choices/0")).put(
      "price",
      450
    );
    db.update("update stock set kitchen=3,version=1 where id='bun'");
    MenuExpansion.upgrade(store);
    assertEquals(3150, Sales.product(store, "taco").path("price").asInt());
    assertEquals(
      450,
      Sales.product(store, "burger").at("/groups/0/choices/0/price").asInt()
    );
    assertEquals(
      3,
      db.queryForObject(
        "select kitchen from stock where id='bun'",
        Integer.class
      )
    );
  }
}
