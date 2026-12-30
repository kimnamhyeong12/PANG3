package com.fieldwork.service;

import java.net.URI;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.*;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

/** Shared, durable admission BEFORE sending requests; never refunds ambiguous failures. */
@Service
public class ExternalApiQuotaService {
    private static final ZoneId ZONE=ZoneId.of("Asia/Seoul");
    private static final Map<String,Long> LIMITS=Map.ofEntries(
        Map.entry("walk",800L), Map.entry("car",8000L), Map.entry("car-destinations",800L),
        Map.entry("car-origins",800L), Map.entry("address",80000L), Map.entry("region",80000L),
        Map.entry("reverse",80000L), Map.entry("keyword",80000L), Map.entry("map-web",240000L),
        Map.entry("map-native",240000L), Map.entry("navigation",80000L));
    private final JdbcTemplate sql;
    private final Environment env;
    private final TransactionTemplate isolated;
    private final Clock clock;
    @Autowired public ExternalApiQuotaService(JdbcTemplate sql,Environment env,PlatformTransactionManager manager) {
        this(sql,env,manager,Clock.systemUTC());
    }
    ExternalApiQuotaService(JdbcTemplate sql,Environment env,PlatformTransactionManager manager,Clock clock) {
        this.sql=sql; this.env=env; this.clock=clock;
        isolated=new TransactionTemplate(manager);
        isolated.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        isolated.setTimeout(5);
    }
    public boolean enabled() { return env.getProperty("fieldwork.api-quota.enabled",Boolean.class,true); }
    private long limit(String product) {
        Long max=LIMITS.get(product);
        if(max==null)throw new IllegalArgumentException("지원하지 않는 지도 기능입니다.");
        return Math.max(0,Math.min(max,env.getProperty("fieldwork.api-quota.daily."+product,Long.class,max)));
    }
    private long monthlyLimit() {
        return Math.max(0,Math.min(2400000L,env.getProperty("fieldwork.api-quota.monthly",Long.class,2400000L)));
    }
    public void reserve(URI uri) { reserve(classify(uri),1); }
    static String classify(URI uri) {
        String host=uri.getHost(), path=uri.getPath();
        if("dapi.kakao.com".equals(host))return switch(path) {
            case "/v2/routing/walk" -> "walk";
            case "/v2/local/search/address.json" -> "address";
            case "/v2/local/search/keyword.json" -> "keyword";
            case "/v2/local/geo/coord2address.json" -> "reverse";
            case "/v2/local/geo/coord2regioncode.json" -> "region";
            default -> throw new IllegalArgumentException("지원하지 않는 지도 API입니다.");
        };
        if("apis-navi.kakaomobility.com".equals(host))return switch(path) {
            case "/v1/directions" -> "car";
            case "/v1/destinations/directions" -> "car-destinations";
            case "/v1/origins/directions" -> "car-origins";
            default -> throw new IllegalArgumentException("지원하지 않는 경로 API입니다.");
        };
        throw new IllegalArgumentException("지원하지 않는 공급자입니다.");
    }
    public Instant reserve(String product,long units) {
        long dailyLimit=limit(product);
        if(units<1 || units>100)throw new IllegalArgumentException("사용량 요청을 확인해 주세요.");
        var now=clock.instant().atZone(ZONE);
        String day=now.toLocalDate().toString(),month=YearMonth.from(now).toString();
        Instant dayReset=now.toLocalDate().plusDays(1).atStartOfDay(ZONE).toInstant();
        Instant monthReset=YearMonth.from(now).plusMonths(1).atDay(1).atStartOfDay(ZONE).toInstant();
        if(!enabled())return dayReset;
        String prefix="kakao:1416343:";
        try {
            Instant denied=isolated.execute(status -> {
                // One pre-created lock serializes multi-bucket admission across processes.
                if(sql.query("select used from external_api_usage where bucket=? for update",(r,n)->r.getLong(1),prefix+"gate").isEmpty())
                    throw new IllegalStateException("Quota schema not initialized");
                String dayKey=prefix+"day:"+day+":"+product,monthKey=prefix+"month:"+month;
                long daily=used(dayKey),monthly=used(monthKey);
                if(monthly>monthlyLimit()-units)return monthReset;
                if(daily>dailyLimit-units)return dayReset;
                increment(dayKey,daily,units);increment(monthKey,monthly,units);
                return null;
            });
            if(denied!=null)throw new ExternalApiQuotaException(product,denied);
            return dayReset;
        } catch(ExternalApiQuotaException denied) { throw denied; }
        catch(RuntimeException unavailable) {
            // Fail closed: no fall back to a process-local counter or unmetered call.
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"지도·경로 사용량을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        }
    }
    private long used(String key) {
        var rows=sql.query("select used from external_api_usage where bucket=?",(r,n)->r.getLong(1),key);
        return rows.isEmpty()?0:rows.get(0);
    }
    private void increment(String key,long previous,long units) {
        if(sql.update("update external_api_usage set used=used+? where bucket=?",units,key)==0)
            sql.update("insert into external_api_usage(bucket,used) values(?,?)",key,previous+units);
    }
}
