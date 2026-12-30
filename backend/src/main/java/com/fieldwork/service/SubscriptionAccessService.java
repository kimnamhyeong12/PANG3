package com.fieldwork.service;

import com.fieldwork.entity.WorkGroup;
import com.fieldwork.repository.UserRepository;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;

/** Server-owned access and lifetime trial counters. Shared by app and web. */
@Service
public class SubscriptionAccessService {
    public static final int TRIAL_LIMIT = 7;
    private final Environment environment;
    private final JdbcTemplate sql;
    private final UserRepository users;
    private final PlayBillingService play;
    private final TransactionTemplate transactions;
    private final Clock clock;

    @org.springframework.beans.factory.annotation.Autowired
    public SubscriptionAccessService(Environment environment, JdbcTemplate sql, UserRepository users,
                                     PlayBillingService play, PlatformTransactionManager manager) {
        this(environment, sql, users, play, manager, Clock.systemUTC());
    }
    SubscriptionAccessService(Environment environment, JdbcTemplate sql, UserRepository users,
                              PlayBillingService play, PlatformTransactionManager manager, Clock clock) {
        this.environment=environment; this.sql=sql; this.users=users; this.play=play;
        this.transactions=new TransactionTemplate(manager); this.clock=clock;
    }
    public boolean freeRelease() { return environment.getProperty("fieldwork.release.free",Boolean.class,false); }
    public boolean enforced() { return !freeRelease() && (globalEnforced() || !environment.getProperty("SUBSCRIPTION_ACCESS_TEST_USERS","").isBlank()); }
    private boolean globalEnforced() { return environment.getProperty("SUBSCRIPTION_ACCESS_ENFORCED",Boolean.class,true); }
    private boolean applies(Long userId) {
        if (freeRelease()) return false;
        return globalEnforced() || java.util.Arrays.stream(environment.getProperty("SUBSCRIPTION_ACCESS_TEST_USERS","").split(","))
                .anyMatch(value -> value.trim().equals(userId.toString()));
    }
    public record Status(boolean enforced, String state, boolean canUseBusiness, boolean groupAccess,
                         String trialEndsAt, int visitsUsed, int reportsUsed, int visitsRemaining, int reportsRemaining) {}
    public Status status(Long userId) {
        if (freeRelease()) {
            var user=users.findById(userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
            if ("DELETED".equals(user.getRole())) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
            return new Status(false,"FREE",true,true,"",0,0,0,0);
        }
        if (!applies(userId)) return new Status(false,"UNRESTRICTED",true,true,"",0,0,7,7);
        var user=users.findById(userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        if ("DELETED".equals(user.getRole())) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        Instant now=clock.instant();
        boolean paid=paid(userId,now);
        Instant start=user.getRegisteredAt();
        if (start==null) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"체험 기간을 확인하지 못했습니다.");
        Instant end=start.plus(Duration.ofDays(7));
        var usage=sql.query("select visits_used,reports_used from trial_usage where user_id=?",
                (r,n) -> new int[]{r.getInt(1),r.getInt(2)},userId);
        int visits=usage.isEmpty()?0:usage.get(0)[0], reports=usage.isEmpty()?0:usage.get(0)[1];
        boolean trial=now.isBefore(end);
        return new Status(true,paid?"SUBSCRIBED":trial?"TRIAL":"EXPIRED",paid||trial,paid,end.toString(),
                visits,reports,Math.max(0,7-visits),Math.max(0,7-reports));
    }
    private boolean paid(Long userId,Instant now) {
        if (sql.queryForObject("select count(*) from subscription_access_grants where user_id=? and expires_at>?",Long.class,
                userId,Timestamp.from(now))>0) return true;
        // A bounded cache is refreshed against Google, including canceled/refunded purchases. Never trust client flags.
        {
            var receipts=sql.query("select purchase_token,verified_at,expires_at,active from play_receipts where user_id=?",
                    (r,n) -> new Receipt(r.getString(1),r.getTimestamp(2).toInstant(),r.getTimestamp(3).toInstant(),r.getBoolean(4)),userId);
            boolean active=false;
            for(var receipt:receipts) {
                boolean fresh=receipt.verifiedAt().plus(Duration.ofMinutes(5)).isAfter(now);
                // A period ending may be a renewal. Do not deny access until the cache TTL runs out.
                boolean activePeriodEnded=receipt.active() && !receipt.expiresAt().isAfter(now);
                if (fresh && !activePeriodEnded) {
                    active |= receipt.active() && receipt.expiresAt().isAfter(now);
                } else {
                    // HTTP admission refreshes before business transactions acquire account/task locks.
                    // Never perform an external refresh/write while a read-only or already locked transaction is open.
                    if(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive())
                        throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"구독 상태를 다시 확인한 후 시도해 주세요.");
                    Map<String,Object> result=verifyAndStore(userId,receipt.token());
                    active |= Boolean.TRUE.equals(result.get("active"));
                }
            }
            return active;
        }
    }
    private record Receipt(String token,Instant verifiedAt,Instant expiresAt,boolean active) {}
    /** Used by identifier-only event delivery; no external calls or writes in transaction callbacks. */
    public boolean cachedGroupAccess(Long userId) {
        if(!applies(userId)) return true;
        Instant now=clock.instant();
        return sql.queryForObject("select count(*) from subscription_access_grants where user_id=? and expires_at>?",Long.class,userId,Timestamp.from(now))>0
                || sql.queryForObject("select count(*) from play_receipts where user_id=? and active=true and expires_at>? and verified_at>?",
                        Long.class,userId,Timestamp.from(now),Timestamp.from(now.minusSeconds(300)))>0;
    }
    public Map<String,Object> verifyAndStore(Long userId,String token) {
        if (freeRelease()) throw new ResponseStatusException(HttpStatus.GONE,"현재 무료 버전에서는 구매를 받지 않습니다.");
        Map<String,Object> verified=play.verify(userId,token);
        transactions.executeWithoutResult(tx -> {
            var user=users.findProfileForUpdate(userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
            if ("DELETED".equals(user.getRole())) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
            String hash=AuthSessionService.hash(token);
            var owners=sql.queryForList("select user_id from play_receipts where token_hash=?",Long.class,hash);
            if(!owners.isEmpty() && !userId.equals(owners.get(0)))
                throw new ResponseStatusException(HttpStatus.FORBIDDEN,"다른 계정의 구매입니다.");
            Timestamp now=Timestamp.from(clock.instant()), expiry=Timestamp.from(Instant.parse(verified.get("expiresAt").toString()));
            if(owners.isEmpty()) sql.update("insert into play_receipts(token_hash,user_id,purchase_token,verified_at,expires_at,active,state) values(?,?,?,?,?,?,?)",
                    hash,userId,token,now,expiry,verified.get("active"),verified.get("state"));
            else sql.update("update play_receipts set verified_at=?,expires_at=?,active=?,state=? where token_hash=? and user_id=?",
                    now,expiry,verified.get("active"),verified.get("state"),hash,userId);
        });
        return verified;
    }
    public void requireBusiness(Long userId) {
        if(!status(userId).canUseBusiness()) throw payment("체험 기간이 끝났습니다. 구독 후 기존 자료 조회·다운로드와 업무 기능을 이용할 수 있습니다.");
    }
    public void requireGroup(Long userId) {
        if(!status(userId).groupAccess()) throw payment("그룹 기능은 구독 후 이용할 수 있습니다.");
    }
    public void requireWorkspace(Long userId,WorkGroup group) {
        if(group!=null && !group.isPersonal()) requireGroup(userId);
    }
    /** Caller must be in the same transaction as creation. Lock prevents concurrent limit bypass. */
    public void consume(Long userId,boolean report) {
        if(!applies(userId)) return;
        if(!org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive())
            throw new IllegalStateException("Trial admission requires a business transaction");
        users.findProfileForUpdate(userId).orElseThrow();
        Status access=status(userId);
        if(!access.canUseBusiness()) throw payment("체험 기간이 끝났습니다.");
        if(access.groupAccess()) return;
        String column=report?"reports_used":"visits_used";
        if(sql.queryForObject("select count(*) from trial_usage where user_id=?",Long.class,userId)==0)
            sql.update("insert into trial_usage(user_id,visits_used,reports_used) values(?,0,0)",userId);
        if(sql.update("update trial_usage set "+column+"="+column+"+1 where user_id=? and "+column+"<7",userId)!=1)
            throw payment(report?"체험 보고서 7건을 모두 사용했습니다. 구독 후 추가할 수 있습니다.":"체험 방문지 7곳을 모두 사용했습니다. 구독 후 추가할 수 있습니다.");
    }
    private ResponseStatusException payment(String message) { return new ResponseStatusException(HttpStatus.PAYMENT_REQUIRED,message); }
}
