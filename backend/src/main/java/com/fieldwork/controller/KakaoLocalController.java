package com.fieldwork.controller;
import com.fieldwork.service.KakaoLocalService;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
@RequestMapping("/api/maps/local")
public class KakaoLocalController {
    private final KakaoLocalService service;
    public KakaoLocalController(KakaoLocalService service){this.service=service;}
    @GetMapping("/{kind}/{operation}")
    public Map<String,Object> lookup(@PathVariable String kind,@PathVariable String operation,@RequestParam Map<String,String> parameters){
        return service.lookup(kind+"/"+operation,parameters);
    }
}
