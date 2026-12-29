package shop.snak;

import static shop.snak.Store.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** One-time upgrade for the seeded demonstration store only. */
final class MenuExpansion {

  private final Store s;
  private final JsonNode spec;
  private final Map<String, JsonNode> original = new LinkedHashMap<>(),
    current = new LinkedHashMap<>();

  private MenuExpansion(Store s) {
    this.s = s;
    try (
      var menu = Demo.class.getResourceAsStream("/menu-expansion.json");
      var legacy = Demo.class.getResourceAsStream("/demo.json")
    ) {
      spec = mapper.readTree(menu);
      for (var p : mapper.readTree(legacy).path("menu"))
        original.put(str(p, "id"), p);
      for (var p : s.shop.path("menu")) current.put(str(p, "id"), p);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  static void upgrade(Store s) {
    if (
      s.shop.has("expandedDemo") ||
      !s.db.queryForObject(
        "select exists(select 1 from points p join members m on m.id=p.member where m.code='S200' and p.reason='Démo' and p.actor='patron' and p.kind='ADJUST')",
        Boolean.class
      )
    ) return;
    new MenuExpansion(s).install();
  }

  private void ingredient(
    String id,
    String name,
    String unit,
    int amount,
    int cost
  ) {
    int inserted = s.db.update(
      "insert into stock(id,name,unit,kitchen,reserve,cost,low) values(?,?,?,?,?,?,?) on conflict(id) do nothing",
      id,
      name,
      unit,
      amount,
      amount,
      cost,
      amount / 5
    );
    if (inserted > 0) s.event(
      "ingredient",
      id,
      obj()
        .put("name", name)
        .put("kitchen", amount)
        .put("reserve", amount)
        .put("reason", "Carte démo")
    );
  }

  static ObjectNode group(String name, int max, String initial) {
    var group = obj()
      .put("name", name)
      .put("max", max)
      .put("min", initial == null ? 0 : 1);
    if (initial != null) group.put("defaultChoice", initial);
    group.putArray("choices");
    return group;
  }

  static ObjectNode choice(
    ObjectNode group,
    String name,
    int price,
    String ingredient,
    int qty
  ) {
    var c = ((ArrayNode) group.get("choices"))
      .addObject()
      .put("name", name)
      .put("price", price);
    c.putArray("stations").add("Comptoir");
    var recipe = c.putObject("recipe");
    if (ingredient != null) recipe.put(ingredient, qty);
    return c;
  }

  private ObjectNode food(JsonNode row) {
    String id = row.get(0).asText();
    boolean taco = id.startsWith("taco");
    var item = obj()
      .put("id", id)
      .put("name", row.get(1).asText())
      .put("price", row.get(2).asInt())
      .put("photo", id)
      .put("category", taco ? "Tacos" : "Burgers");
    item.putArray("stations").add("Chaud").add("Comptoir");
    var recipe = item.putObject("recipe").put("paper", 1);
    recipe.setAll((ObjectNode) row.get(3));
    if (taco) recipe.put("wrap", 1).put("fries", 80);
    else recipe.put("bun", 1);
    var sauce = group("Sauces", 2, taco ? "Sauce maison" : "Sans sauce");
    choice(sauce, "Sans sauce", 0, null, 0).put("exclusive", true);
    choice(sauce, "Sauce maison", 0, "sauce", 20);
    spec
      .path("sauces")
      .fields()
      .forEachRemaining(e ->
        choice(sauce, e.getValue().asText(), 0, e.getKey(), 20)
      );
    var cheese = group("Fromage", 1, "Sans fromage");
    choice(cheese, "Sans fromage", 0, null, 0);
    choice(cheese, "Fromage", 300, "cheese", 1);
    choice(cheese, "Double cheddar", 500, "cheese", 2);
    choice(cheese, "Sauce fromagère", 400, "cheese_sauce", 30);
    var extras = group("Suppléments", 2, null);
    choice(extras, "Extra sauce", 200, "sauce", 20).put("requiresSauce", true);
    choice(extras, "Extra frites", 400, "fries", 80)
      .putArray("stations")
      .add("Chaud");
    item.putArray("groups").add(sauce).add(cheese).add(extras);
    return item;
  }

  private ObjectNode drink(JsonNode row) {
    String id = row.get(0).asText(),
      name = row.get(1).asText();
    if (!id.equals("water")) ingredient(
      id,
      name + " " + row.get(5).asText(),
      "pc",
      12,
      row.get(4).asInt()
    );
    var item = obj()
      .put("id", id)
      .put("name", name)
      .put("category", "Boissons")
      .put("photo", row.get(2).asText())
      .put("price", row.get(3).asInt())
      .put("size", row.get(5).asText());
    item.putObject("recipe").put(id, 1);
    item.putArray("stations").add("Comptoir");
    var service = group("Service", 1, "Fraîche");
    choice(service, "Fraîche", 0, null, 0);
    choice(service, "Température ambiante", 0, null, 0);
    item.putArray("groups").add(service);
    return item;
  }

  private void include(ArrayNode menu, ObjectNode item) {
    String id = str(item, "id");
    var existing = current.remove(id);
    var legacy = original.get(id);
    if (existing == null) {
      if (legacy == null) menu.add(item);
      return;
    }
    if (
      legacy == null ||
      !existing.path("groups").equals(legacy.path("groups")) ||
      !existing.path("recipe").equals(legacy.path("recipe"))
    ) {
      menu.add(existing);
      return;
    }
    for (String key : List.of(
      "price",
      "category",
      "name",
      "stations",
      "photo",
      "paused"
    ))
      if (
        existing.has(key) && !existing.path(key).equals(legacy.path(key))
      ) item.set(key, existing.get(key));
    menu.add(item);
  }

  private void install() {
    ingredient("breading", "Panure crispy", "g", 1500, 1);
    ingredient("cheese_sauce", "Sauce fromagère", "ml", 1000, 2);
    spec
      .path("sauces")
      .fields()
      .forEachRemaining(e ->
        ingredient(e.getKey(), "Sauce " + e.getValue().asText(), "ml", 1000, 1)
      );
    var menu = arr();
    for (var row : spec.path("food")) include(menu, food(row));
    for (var row : spec.path("drinks")) include(menu, drink(row));
    current.values().forEach(menu::add);
    s.shop.set("menu", menu);
    s.shop
      .put("expandedDemo", true)
      .put("version", s.shop.path("version").asInt() + 1);
    // Record the first demo bun batch using actual flour and only for untouched balances.
    var inventory = new Inventory(s, true);
    var bun = inventory.stock.get("bun");
    var flour = inventory.stock.get("flour");
    if (
      bun != null &&
      flour != null &&
      bun.path("version").asInt() == 0 &&
      flour.path("version").asInt() == 0 &&
      bun.path("kitchen").asInt() == 0 &&
      flour.path("kitchen").asInt() >= 1000
    ) {
      var batch = obj()
        .put("id", "bun")
        .put("qty", 10)
        .put("reason", "Ouverture de la carte démo");
      batch.putObject("inputs").put("flour", 1000);
      inventory.command("batch", batch);
    }
    Catalog.view(s, obj(), true);
    s.event(
      "catalog",
      "menu",
      obj().put("reason", "Extension carte démo").put("products", menu.size())
    );
    s.saveShop();
  }
}
