package shop.snak;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import static shop.snak.Store.*;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties="demo=true")
class ServiceTest {
 static PostgreSQLContainer<?> pg=new PostgreSQLContainer<>("postgres:17-alpine");
 @DynamicPropertySource static void props(DynamicPropertyRegistry r){
 pg.start();r.add("spring.datasource.url",pg::getJdbcUrl);r.add("spring.datasource.username",pg::getUsername);r.add("spring.datasource.password",pg::getPassword);}
 @Autowired Service service; @Autowired org.springframework.jdbc.core.JdbcTemplate db;
 @BeforeEach void reset(){
 db.execute("truncate events,commands,refunds,orders,drafts,shifts cascade");
 var s=new Store(db,"patron");Demo.load(s);s.saveShop();call("open",obj().put("amount",20000));}
 ObjectNode call(String op,ObjectNode b){if(!b.has("key"))b.put("key",UUID.randomUUID().toString());return service.execute("patron",op,b);}
 ObjectNode basket(String... ids){var d=obj().put("id",UUID.randomUUID().toString()).put("channel","Terrasse").put("version",0);
 var lines=d.putArray("lines");for(String id:ids)lines.add(obj().put("id",id).put("qty",1));return d;}
 ObjectNode quote(ObjectNode d){call("draft",d);d.remove("key");return call("quote",d.put("version",1)).retain("id","version","token").put("received",10000).put("tender","cash");}
 ObjectNode view(){return service.state("patron","","",0);}
 @Test void serviceFlow(){
 var b=quote(basket("taco","water")).put("received",5000);
 var q=call("pay",b);assertEquals(1500,q.get("change").asInt());assertEquals(q.toString().length(),call("pay",b).toString().length());
 assertEquals(1,view().path("board").size());var w=obj().put("id",str(q,"id"));
 assertThrows(Failure.class,()->call("handover",w.put("version",0)));
 for(int i=0;i<4;i++)call("station",obj().put("id",str(q,"id")).put("version",i).put("station",i<2?"Chaud":"Comptoir"));
 call("handover",w.put("version",4));assertTrue(view().path("board").isEmpty());
 for(String op:List.of("refund","lookup","reports"))assertThrows(Failure.class,()->service.execute("chef",op,obj()));
 }
}
