package shop.snak;
import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;

class RulesTest {
 @Test void phoneAndUnits(){
   assertEquals(Loyalty.normalize("06 12 34 56 78"),Loyalty.normalize("+212612345678"));
   assertThrows(Store.Failure.class,()->Loyalty.normalize("invalid"));
   assertEquals(125,Inventory.round(new BigDecimal("124.5")));
 }
 @Test void stations(){
   assertTrue(Sales.ready(Store.parse("{\"Comptoir\":2}")));
   assertFalse(Sales.ready(Store.parse("{\"Comptoir\":2,\"Chaud\":1}")));
 }
}
