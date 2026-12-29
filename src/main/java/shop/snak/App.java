package shop.snak;

import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import jakarta.servlet.http.*;
import com.fasterxml.jackson.databind.node.*;
import static shop.snak.Store.*;

@SpringBootApplication
@RestController
public class App {
 public static void main(String[] args){SpringApplication.run(App.class,args);}
 @Bean static BCryptPasswordEncoder encoder(){return new BCryptPasswordEncoder(11);}
 @Bean SecurityFilterChain security(HttpSecurity h)throws Exception{
 return h.authorizeHttpRequests(a->a.anyRequest().permitAll()).headers(a->a.contentSecurityPolicy(c->c.policyDirectives("default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"))).build();}
 @org.springframework.beans.factory.annotation.Autowired Service service;
 @GetMapping("/api") Object state(HttpSession s,CsrfToken csrf,@RequestParam(defaultValue="") String from,@RequestParam(defaultValue="") String to,@RequestParam(defaultValue="0") int shift){
 return service.state((String)s.getAttribute("login"),from,to,shift).put("csrf",csrf.getToken());}
 @PostMapping("/api/{op}") Object command(@PathVariable String op,@RequestBody ObjectNode b,HttpServletRequest r){
 var s=r.getSession();
 if(op.equals("logout")){s.invalidate();return obj();}
 if(op.equals("login")||op.equals("setup")){
 String login=service.authenticate(op,b,r.getRemoteAddr()); r.changeSessionId();s.setAttribute("login",login);return obj();}
 return service.execute((String)s.getAttribute("login"),op,b);}
 @ExceptionHandler(Exception.class) ResponseEntity<?> error(Exception e){
 if(e instanceof Failure f)return ResponseEntity.status(f.status).body(obj().put("error",f.getMessage()));
 if(!(e instanceof org.springframework.dao.DataIntegrityViolationException))e.printStackTrace();
 return ResponseEntity.badRequest().body(obj().put("error","Données invalides ou doublon. Vérifiez les champs."));}
}
