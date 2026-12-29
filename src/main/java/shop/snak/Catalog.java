package shop.snak;

import static shop.snak.Store.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.math.*;
import java.util.*;

class Catalog {

  static void add(ObjectNode recipe, JsonNode extra, int qty) {
    for (var e : extra.properties()) {
      var n = Inventory.decimal(e.getValue());
      check(n.signum() > 0, "Recette invalide");
      recipe.put(
        e.getKey(),
        recipe
          .path(e.getKey())
          .decimalValue()
          .add(n.multiply(BigDecimal.valueOf(qty)))
      );
    }
  }

  static ObjectNode line(Store s, JsonNode p, JsonNode line) {
    int price = number(p, "price", 0);
    var l = obj().put("id", str(p, "id")).put("name", required(p, "name"));
    if (!str(p, "size").isBlank()) l.put(
      "name",
      str(p, "name") + " · " + str(p, "size")
    );
    var recipe = l.putObject("recipe");
    var options = l.putArray("options");
    var parts = l.putArray("parts");
    var stations = new LinkedHashSet<String>();
    var chosen = new HashSet<String>();
    for (var n : line.path("options"))
      check(chosen.add(n.asText()), "Option en double");
    add(recipe, p.path("recipe"), 1);
    for (var v : p.path("stations")) stations.add(v.asText());
    for (var id : p.path("components")) {
      var child = Sales.product(s, id.asText());
      check(
        child.path("components").isEmpty() && child.path("groups").isEmpty(),
        "Composition imbriquée interdite"
      );
      add(recipe, child.path("recipe"), 1);
      parts.add(str(child, "name"));
      for (var v : child.path("stations")) stations.add(v.asText());
    }
    boolean requiresSauce = false,
      hasSauce = false;
    for (var g : p.path("groups")) {
      if (g.path("paused").asBoolean()) continue;
      int count = 0;
      boolean exclusive = false;
      if (!line.isMissingNode() && g.has("defaultChoice")) {
        boolean supplied = false;
        for (var c : g.path("choices"))
          if (chosen.contains(str(c, "name"))) supplied = true;
        if (!supplied) chosen.add(str(g, "defaultChoice"));
      }
      for (var c : g.path("choices"))
        if (chosen.remove(str(c, "name"))) {
          check(!c.path("paused").asBoolean(), "Option indisponible");
          count++;
          exclusive |= c.path("exclusive").asBoolean();
          requiresSauce |= c.path("requiresSauce").asBoolean();
          if (
            str(g, "name").equals("Sauces") && !c.path("exclusive").asBoolean()
          ) hasSauce = true;
          options.add(str(c, "name"));
          price = Math.addExact(price, number(c, "price", 0));
          add(recipe, c.path("recipe"), 1);
          for (var v : c.path("stations")) stations.add(v.asText());
        }
      check(
        !exclusive || count == 1,
        "Sans sauce ne peut pas être combiné avec une autre sauce."
      );
      if (!line.isMissingNode()) check(
        count >= number(g, "min", 0) && count <= number(g, "max", 0),
        "Vérifiez les choix • " + str(g, "name")
      );
    }
    check(
      !requiresSauce || hasSauce,
      "Choisissez une sauce ou retirez le supplément sauce."
    );
    check(
      chosen.isEmpty() &&
        !stations.isEmpty() &&
        Set.of("Chaud", "Comptoir").containsAll(stations),
      "Option ou poste invalide"
    );
    l.set("stations", mapper.valueToTree(stations));
    return l.put("price", price);
  }

  static void estimate(
    Inventory inv,
    ObjectNode p,
    JsonNode recipe,
    boolean owner
  ) {
    long left = Long.MAX_VALUE;
    var cost = BigDecimal.ZERO;
    boolean known = true;
    for (var e : recipe.properties()) {
      var n = Inventory.decimal(e.getValue());
      check(n.signum() > 0, "Quantité invalide");
      var a = inv.item(e.getKey(), n);
      left = Math.min(
        left,
        a.path("kitchen").decimalValue().divideToIntegralValue(n).longValue()
      );
      known &= !a.path("cost").isNull();
      cost = cost.add(a.path("cost").decimalValue().multiply(n));
    }
    if (left != Long.MAX_VALUE) p.put("left", left);
    if (owner && known) p.put("cost", Inventory.round(cost));
  }

  static void view(Store s, ObjectNode out, boolean validate) {
    var inv = new Inventory(s, false);
    var copy = s.shop.deepCopy();
    var ids = new HashSet<String>();
    for (var v : copy.path("menu")) {
      var p = (ObjectNode) v;
      check(ids.add(required(p, "id")), "Code en double");
      required(p, "category");
      check(
        p.path("recipe").isObject() &&
          (!p.path("recipe").isEmpty() ||
            !p.path("components").isEmpty() ||
            p.path("untracked").asBoolean()),
        "Recette ou exclusion explicite requise"
      );
      ObjectNode base;
      try {
        base = line(s, p, MissingNode.getInstance());
      } catch (Failure f) {
        if (validate) throw f;
        p.put("paused", true);
        continue;
      }
      estimate(inv, p, base.path("recipe"), s.owner());
      var names = new HashSet<String>();
      for (var group : p.path("groups")) {
        required(group, "name");
        check(
          number(group, "min", 0) <= number(group, "max", 0) &&
            group.path("max").asInt() <= group.path("choices").size(),
          "Limites invalides"
        );
        if (group.has("defaultChoice")) {
          boolean validDefault = false;
          for (var c : group.path("choices"))
            if (
              str(c, "name").equals(str(group, "defaultChoice")) &&
              !c.path("paused").asBoolean() &&
              number(c, "price", 0) == 0
            ) validDefault = true;
          check(
            validDefault && group.path("max").asInt() > 0,
            "Choix par défaut invalide • " + str(group, "name")
          );
        }
        for (var c : group.path("choices")) {
          check(names.add(required(c, "name")), "Option en double");
          number(c, "price", 0);
          var combined = (ObjectNode) base.get("recipe").deepCopy();
          add(combined, c.path("recipe"), 1);
          estimate(inv, (ObjectNode) c, combined, false);
        }
      }
    }
    out.set("shop", copy);
    if (s.owner()) {
      out.set("stock", mapper.valueToTree(inv.stock.values()));
      out.set(
        "moves",
        s.rows(
          "select to_jsonb(e) from events e where action in ('sale','receive','transfer','waste','count','batch','input','loss','return','adjustStock') order by seq desc limit 500"
        )
      );
    }
  }

  static void save(Store s, ObjectNode b) {
    current(number(b, "version", 0) == s.shop.path("version").asInt());
    var old = s.shop.deepCopy();
    check(b.path("menu").isArray(), "Carte invalide");
    s.shop.set("menu", b.path("menu"));
    s.shop
      .put("version", number(b, "version", 0) + 1)
      .put("name", required(b, "name"))
      .put("delay", number(b, "delay", 1));
    var states = new ArrayList<Boolean>();
    for (var v : s.shop.path("menu")) {
      states.add(v.path("paused").asBoolean());
      ((ObjectNode) v).put("paused", false);
    }
    view(s, obj(), true);
    int i = 0;
    for (var v : s.shop.path("menu"))
      ((ObjectNode) v).put("paused", states.get(i++));
    s.saveShop();
    var change = obj();
    change.set("before", old);
    change.set("after", s.shop);
    s.event("catalog", "menu", change);
  }
}
