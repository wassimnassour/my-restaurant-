package shop.snak;

import static shop.snak.Store.*;

import java.util.Map;
import org.flywaydb.core.api.configuration.FluentConfiguration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.flyway.FlywayConfigurationCustomizer;
import org.springframework.stereotype.Component;

@Component
class Demo implements FlywayConfigurationCustomizer {

  @Value("${demo}")
  boolean enabled;

  @Override
  public void customize(FluentConfiguration configuration) {
    configuration.placeholders(Map.of("snakDemo", Boolean.toString(enabled)));
  }

  static void load(Store s) {
    try (var in = Demo.class.getResourceAsStream("/demo.json")) {
      var data = mapper.readTree(in);
      s.shop.set("menu", data.get("menu"));
      for (var a : data.path("stock"))
        s.db.update(
          "insert into stock(id,name,unit,kitchen,reserve,cost,low) values(?,?,?,?,?,?,?)",
          a.get(0).asText(),
          a.get(1).asText(),
          a.get(2).asText(),
          a.get(3).asInt(),
          a.get(3).asInt(),
          a.get(4).asInt(),
          a.get(3).asInt() / 5
        );
      s.db.update(
        "insert into members(name,code) values('Lina','S000'),('Sami','S200')"
      );
      Loyalty.post(
        s,
        s.db.queryForObject(
          "select id::text from members where code='S200'",
          String.class
        ),
        null,
        "ADJUST",
        200,
        "Démo"
      );
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }
}
