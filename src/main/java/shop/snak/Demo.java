package shop.snak;
import static shop.snak.Store.*;
class Demo {
 static void load(Store s){
 try(var in=Demo.class.getResourceAsStream("/demo.json")){
 var data=mapper.readTree(in);
 s.shop.set("menu",data.get("menu"));
 for(var a:data.path("stock"))s.db.update("insert into stock(id,name,unit,kitchen,reserve,cost,low) values(?,?,?,?,?,?,?)",a.get(0).asText(),a.get(1).asText(),a.get(2).asText(),a.get(3).asInt(),a.get(3).asInt(),a.get(4).asInt(),a.get(3).asInt()/5);
 // members
 }catch(Exception e){throw new IllegalStateException(e);}}
}
