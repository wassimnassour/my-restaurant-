package shop.snak;
import static shop.snak.Store.*;
class Demo {
 static void load(Store s){
 s.shop.set("menu",parse("""
 {"items":[
 {"id":"taco","name":"Tacos poulet","category":"Tacos","price":3000,"stations":["Chaud","Comptoir"]},
 {"id":"burger","name":"Burger classique","category":"Burgers","price":3500,"stations":["Chaud","Comptoir"]},
 {"id":"water","name":"Eau","category":"Boissons","price":500,"stations":["Comptoir"]}
 ]}
 """).get("items"));}
}
