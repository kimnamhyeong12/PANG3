package designprobe;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fieldwork.config.FieldworkProperties;
import com.fieldwork.entity.*;
import com.fieldwork.repository.*;
import com.fieldwork.service.*;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.*;
import org.aopalliance.intercept.MethodInterceptor;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.*;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.context.*;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import static org.mockito.Mockito.mock;

/** Real service/JPA/transaction reproduction. Only external collaborators are mocked.
 * Hooks pause AFTER an actual operation; they never replace a result or modify data.
 */
public class DesignReproduction {
    interface Hook { void after(Object[] args, Object result) throws Exception; }
    static final Map<String,Hook> HOOKS=new ConcurrentHashMap<>();
    @Configuration @EnableAutoConfiguration
    @EntityScan({"com.fieldwork.entity","com.fieldwork.sync"})
    @EnableJpaRepositories("com.fieldwork.repository")
    @Import({GroupService.class,TaskService.class,TaskProgressService.class,TaskTransferService.class,
        BulkLocationService.class,SocialVerificationService.class,FieldworkProperties.class,
        FileStorageService.class,PhotoLocationService.class,SupportInquiryService.class,FacilityRegistryService.class,
        FacilityEvidenceService.class,GroupInviteLinkService.class,ProjectService.class,
        CompiledReportService.class,ReportHtmlRenderer.class,StaticMapService.class,
        AdminDongService.class,ReportRetentionService.class})
    static class Config {
        @Bean PasswordEncoder encoder(){return new BCryptPasswordEncoder(4);}
        @Bean PushNotificationService push(){return mock(PushNotificationService.class);}
        @Bean AiReportService ai(){return mock(AiReportService.class);}
        @Bean SupportAttachmentService attachments(){return mock(SupportAttachmentService.class);}
        @Bean static BeanPostProcessor schedulingHooks(){return new BeanPostProcessor(){
            public Object postProcessAfterInitialization(Object bean,String name){
                String hookName=bean instanceof TaskService?"taskService":name;
                if(!Set.of("groupMemberRepository","workGroupRepository","supportInquiryRepository",
                    "facilityApplicationRepository","groupInvitationRepository","taskService").contains(hookName))return bean;
                ProxyFactory factory=new ProxyFactory(bean);
                if(hookName.equals("taskService"))factory.setProxyTargetClass(true);
                factory.addAdvice((MethodInterceptor)call->{
                    Object result=call.proceed();
                    Hook hook=HOOKS.get(hookName+"."+call.getMethod().getName());
                    if(hook!=null && Thread.currentThread().getName().startsWith("probe-"))hook.after(call.getArguments(),result);
                    return result;
                });
                return factory.getProxy();
            }
        };}
    }

    final ConfigurableApplicationContext context;
    final JdbcTemplate db;
    final TransactionTemplate tx;
    final TaskService tasks;
    final TaskProgressService records;
    final GroupService groups;
    final TaskTransferService transfers;
    final ObjectMapper json=new ObjectMapper().findAndRegisterModules();
    final List<Map<String,Object>> results=new ArrayList<>();
    final Path runtime;
    DesignReproduction(ConfigurableApplicationContext c,Path root){
        context=c;runtime=root;db=c.getBean(JdbcTemplate.class);tx=new TransactionTemplate(c.getBean(PlatformTransactionManager.class));
        tasks=c.getBean(TaskService.class);records=c.getBean(TaskProgressService.class);groups=c.getBean(GroupService.class);transfers=c.getBean(TaskTransferService.class);
    }
    <T>T bean(Class<T> type){return context.getBean(type);}
    long count(String sql,Object...args){return db.queryForObject(sql,Long.class,args);}
    static long id(Map<String,Object> row,String name){return ((Number)row.get(name)).longValue();}
    static void await(CountDownLatch latch)throws Exception{if(!latch.await(25,TimeUnit.SECONDS))throw new TimeoutException("Scheduling gate timeout");}
    static void barrier(CyclicBarrier gate)throws Exception{gate.await(25,TimeUnit.SECONDS);}
    static String error(Throwable e){while(e instanceof ExecutionException||e instanceof CompletionException){e=e.getCause();}return e.getClass().getSimpleName()+": "+Objects.toString(e.getMessage(),"").replaceAll("[\\r\\n]+"," ").substring(0,Math.min(600,Objects.toString(e.getMessage(),"").replaceAll("[\\r\\n]+"," ").length()));}
    static Future<Object> async(String name,Callable<?> job){FutureTask<Object> f=new FutureTask<>(()->{try{return job.call();}catch(Throwable e){return Map.of("error",error(e));}});new Thread(f,"probe-"+name).start();return f;}
    static Object get(Future<Object> f)throws Exception{return f.get(35,TimeUnit.SECONDS);}
    static boolean success(Object value){return !(value instanceof Map<?,?> map && map.containsKey("error"));}
    record Fixture(long a,long b,long group){}
    User user(){User u=new User();u.setLoginId("probe-"+UUID.randomUUID());u.setName("Synthetic User");u.setRole("USER");u.setPassword(bean(PasswordEncoder.class).encode("probe-password"));return bean(UserRepository.class).saveAndFlush(u);}
    Fixture fixture(){return tx.execute(s->{
        User a=user(),b=user();WorkGroup g=new WorkGroup();g.setName("Synthetic group");g.setLeader(a);g.setPersonal(false);bean(WorkGroupRepository.class).saveAndFlush(g);
        for(User u:List.of(a,b)){GroupMember m=new GroupMember();m.setGroup(g);m.setUser(u);m.setRole(u==a?"LEADER":"MEMBER");bean(GroupMemberRepository.class).saveAndFlush(m);}
        return new Fixture(a.getUserId(),b.getUserId(),g.getGroupId());
    });}
    Map<String,Object> location(Fixture f){return new HashMap<>(Map.of("createdByUserId",f.a,"groupId",f.group,"detailAddress","Synthetic visit","roadAddress","Test address","lat",35.1,"lng",129.0,"status","pending"));}
    long task(Fixture f){return id(tasks.createFromFrontendBody(location(f)),"taskId");}
    Map<String,Object> record(long task,long performer){return new HashMap<>(Map.of("taskId",task,"userId",performer,"reportName","Synthetic report","mainComment","same submission","progressStatus","working","latitude",35.1,"longitude",129.0,"fieldPhotos",List.of()));}
    interface Probe{Map<String,Object> run()throws Exception;}
    void run(String name,Probe p){
        Map<String,Object> row=new LinkedHashMap<>();row.put("case",name);
        try{row.putAll(p.run());}catch(Throwable e){row.put("status","HARNESS_ERROR");row.put("error",error(e));}
        finally{HOOKS.clear();}
        results.add(row);System.out.println("PROBE_RESULT "+write(row));
        try{Files.writeString(runtime.resolve("results.json"),json.writerWithDefaultPrettyPrinter().writeValueAsString(results));}catch(Exception e){throw new RuntimeException(e);}
    }
    String write(Object o){try{return json.writeValueAsString(o);}catch(Exception e){throw new RuntimeException(e);}}
    Map<String,Object> result(boolean reproduced,Object...pairs){Map<String,Object> r=new LinkedHashMap<>();r.put("status",reproduced?"REPRODUCED":"NOT_REPRODUCED");for(int i=0;i<pairs.length;i+=2)r.put(pairs[i].toString(),pairs[i+1]);return r;}

    void probes(){
        run("R01_single_and_bulk_replay",()->{
            Fixture f=fixture();Map<String,Object> body=location(f);long first=id(tasks.createFromFrontendBody(body),"taskId"),second=id(tasks.createFromFrontendBody(body),"taskId");
            var bulk=new com.fieldwork.dto.BulkLocationRequest(f.a,f.group,List.of(new com.fieldwork.dto.BulkLocationRequest.Row(1,"Synthetic address","35.2","129.1",null,"Synthetic bulk",null)));
            Object b1=bean(BulkLocationService.class).importLocations(bulk),b2=bean(BulkLocationService.class).importLocations(bulk);
            long rows=count("select count(*) from task where group_id=?",f.group);
            return result(first!=second&&rows==4,"samePayloadTaskIds",List.of(first,second),"tasksAfterTwoSingleAndTwoBulkCalls",rows,"assignments",count("select count(*) from task_assignments where group_id=?",f.group),"bulkResponses",List.of(b1,b2));
        });
        run("R02_new_record_replay_and_existing_revision_control",()->{
            Fixture f=fixture();long t=task(f);Map<String,Object> body=record(t,f.a);Map<String,Object> one=records.saveFromJson(body),two=records.saveFromJson(body);
            Map<String,Object> edit=new HashMap<>(body);edit.put("progressId",one.get("progressId"));edit.put("expectedRevision",one.get("revision"));edit.put("mainComment","first update");records.saveFromJson(edit);
            String stale="accepted";try{records.saveFromJson(edit);}catch(Exception e){stale=error(e);}
            return result(!one.get("progressId").equals(two.get("progressId")),"progressIds",List.of(one.get("progressId"),two.get("progressId")),"rows",count("select count(*) from task_progress where task_id=?",t),"staleExistingEdit",stale);
        });
        run("CONTROL_place_task_project_cardinality_and_delete",()->{
            Fixture f=fixture();ProjectService project=bean(ProjectService.class);
            long p1=id(project.create(f.group,f.a,Map.of("name","Synthetic P1")),"projectId"),p2=id(project.create(f.group,f.a,Map.of("name","Synthetic P2")),"projectId");
            Map<String,Object> body=location(f);body.put("projectId",p1);body.put("adminDong","Synthetic dong");
            long t1=id(tasks.createFromFrontendBody(body),"taskId"),t2=id(tasks.createFromFrontendBody(body),"taskId");
            long places=count("select count(*) from project_places where project_id=?",p1);
            project.linkTasks(p2,f.a,List.of(t1));long projectsBefore=count("select count(*) from project_tasks where task_id=?",t1);
            project.delete(p1,f.a);
            long surviving=count("select count(*) from task where task_id in (?,?)",t1,t2),remaining=count("select count(*) from project_tasks where project_id=? and task_id=?",p2,t1),refs=count("select count(*) from task where task_id in (?,?) and project_place_id is not null",t1,t2);
            return Map.of("status",places==1&&projectsBefore==2&&surviving==2&&remaining==1&&refs==0?"CONTROL_PASS":"CONTROL_FAIL","placesForTwoTaskCreations",places,"tasksCreated",2,"projectsLinkedToSameTask",projectsBefore,"tasksAfterDeletingFirstProject",surviving,"secondProjectLinkRemains",remaining,"danglingPlaceRefs",refs);
        });
        run("R03_two_member_concurrent_leave",()->{
            Fixture f=fixture();CountDownLatch bothRead=new CountDownLatch(2),allowA=new CountDownLatch(1),allowB=new CountDownLatch(1);
            HOOKS.put("groupMemberRepository.findByGroupOrderByJoinedAtAsc",(args,res)->{if(((WorkGroup)args[0]).getGroupId()!=f.group)return;bothRead.countDown();await(Thread.currentThread().getName().endsWith("leave-A")?allowA:allowB);});
            Future<Object>a=async("leave-A",()->groups.leaveGroup(f.group,f.a,"probe-password")),b=async("leave-B",()->groups.leaveGroup(f.group,f.b,"probe-password"));
            Object ra,rb;try{await(bothRead);allowA.countDown();ra=get(a);allowB.countDown();rb=get(b);}finally{allowA.countDown();allowB.countDown();}
            long remaining=count("select count(*) from group_members where group_id=?",f.group);
            long leaderMember=count("select count(*) from group_members m join work_groups g on g.group_id=m.group_id and g.leader_id=m.user_id where g.group_id=?",f.group);
            return result(success(ra)&&success(rb)&&remaining==0,"A",ra,"B",rb,"remainingMembers",remaining,"leaderHasMembership",leaderMember);
        });
        run("R04_save_paused_after_permission_then_transfer",()->{
            Fixture f=fixture();long t=task(f);long request=id(transfers.create(f.group,f.a,f.b,List.of(t),null,null,null),"id");
            CountDownLatch validated=new CountDownLatch(1),resume=new CountDownLatch(1);
            HOOKS.put("taskService.requireEditor",(args,res)->{if(((Long)args[0])==t){validated.countDown();await(resume);}});
            Future<Object>save=async("save-old-owner",()->records.saveFromJson(record(t,f.a)));Object accepted,saved;
            try{await(validated);accepted=transfers.respond(f.group,request,f.b,true);resume.countDown();saved=get(save);}finally{resume.countDown();}
            long owner=db.queryForObject("select current_assignee_user_id from task where task_id=?",Long.class,t),assignee=db.queryForObject("select assignee_id from task_assignments where task_id=?",Long.class,t);
            return result(success(saved),"transfer",accepted,"save",saved,"oldOwner",f.a,"newOwner",f.b,"finalTaskOwner",owner,"finalAssignmentOwner",assignee,"inconsistentOwners",owner!=assignee);
        });
        run("R05_delete_pending_task_under_pending_transfer",()->{
            Fixture f=fixture();long t=task(f);long request=id(transfers.create(f.group,f.a,f.b,List.of(t),null,null,null),"id");
            tasks.deletePendingTask(t);String accept="accepted";try{transfers.respond(f.group,request,f.b,true);}catch(Exception e){accept=error(e);}
            String state=db.queryForObject("select status from task_transfer_requests where id=?",String.class,request);
            return result(count("select count(*) from task where task_id=?",t)==0&&state.equals("PENDING"),"taskRows",count("select count(*) from task where task_id=?",t),"orphanItems",count("select count(*) from task_transfer_items where request_id=? and task_id=?",request,t),"accept",accept,"requestStatus",state);
        });
        run("R06_support_same_request_key_concurrent",()->{
            Fixture f=fixture();String key=UUID.randomUUID().toString();CyclicBarrier gate=new CyclicBarrier(2);
            HOOKS.put("supportInquiryRepository.findByUser_UserIdAndRequestKey",(args,res)->{if(args[1].equals(key))barrier(gate);});
            Callable<Long> action=()->bean(SupportInquiryService.class).send(f.a,"probe@example.test","Synthetic","Test content","test","test","기타",key);
            Future<Object> fa=async("support-A",action),fb=async("support-B",action);Object a=get(fa),b=get(fb);HOOKS.clear();Object retry=action.call();
            return result(success(a)!=success(b),"A",a,"B",b,"rows",count("select count(*) from support_inquiries where user_id=? and request_key=?",f.a,key),"retryReturns",retry);
        });
        run("R06_facility_same_request_key_concurrent_and_file_compensation",()->{
            Fixture f=fixture();String key=UUID.randomUUID().toString();CyclicBarrier gate=new CyclicBarrier(2);
            HOOKS.put("facilityApplicationRepository.findByUser_UserIdAndRequestKey",(args,res)->{if(args[1].equals(key))barrier(gate);});
            byte[] photo=Files.readAllBytes(Path.of("web/scripts/fixtures/gps.jpg"));
            var input=new FacilityRegistryService.Input("Synthetic facility","test","Test address","",LocalDate.now(ZoneId.of("Asia/Seoul")).toString(),"",key,true);
            Callable<Long> action=()->bean(FacilityRegistryService.class).submit(f.a,input,new org.springframework.mock.web.MockMultipartFile("photo","gps.jpg","image/jpeg",photo),null);
            Future<Object> fa=async("facility-A",action),fb=async("facility-B",action);Object a=get(fa),b=get(fb);Path directory=runtime.resolve("uploads/facility-evidence/"+f.a);long files=0;if(Files.exists(directory))try(var paths=Files.list(directory)){files=paths.count();}
            return result(success(a)!=success(b),"A",a,"B",b,"rows",count("select count(*) from facility_applications where user_id=? and request_key=?",f.a,key),"retainedEvidenceFiles",files);
        });
        run("R06_legacy_invitation_concurrent_accept",()->{
            Fixture f=fixture();long outsider=tx.execute(s->user().getUserId());long invite=tx.execute(s->{GroupInvitation i=new GroupInvitation();i.setGroup(bean(WorkGroupRepository.class).findById(f.group).orElseThrow());i.setInviter(bean(UserRepository.class).findById(f.a).orElseThrow());i.setInvitee(bean(UserRepository.class).findById(outsider).orElseThrow());i.setStatus("PENDING");return bean(GroupInvitationRepository.class).saveAndFlush(i).getInvitationId();});
            CyclicBarrier gate=new CyclicBarrier(2);HOOKS.put("groupMemberRepository.existsByGroupAndUser",(args,res)->{if(((User)args[1]).getUserId()==outsider)barrier(gate);});
            Future<Object> fa=async("invitation-A",()->groups.acceptInvitation(invite,outsider)),fb=async("invitation-B",()->groups.acceptInvitation(invite,outsider));Object a=get(fa),b=get(fb);
            return result(success(a)!=success(b),"A",a,"B",b,"memberships",count("select count(*) from group_members where group_id=? and user_id=?",f.group,outsider));
        });
        run("R07_missing_personal_workspace_concurrent_recovery",()->{
            long uid=tx.execute(s->user().getUserId());CyclicBarrier gate=new CyclicBarrier(2);HOOKS.put("workGroupRepository.findFirstByLeaderAndPersonalTrue",(args,res)->{if(((User)args[0]).getUserId()==uid)barrier(gate);});
            Future<Object> fa=async("personal-A",()->groups.getUserGroups(uid)),fb=async("personal-B",()->groups.getUserGroups(uid));Object a=get(fa),b=get(fb);
            long rows=count("select count(*) from work_groups where leader_id=? and is_personal=true",uid);
            return result(rows>1,"A",a,"B",b,"personalWorkspaces",rows);
        });
        run("D01_final_snapshot_after_original_retention_cleanup",()->{
            Fixture f=fixture();long t=task(f);Map<String,Object> saved=records.saveFromJson(record(t,f.a));long pid=id(saved,"progressId");
            Path photo=runtime.resolve("uploads/"+t+"/synthetic.jpg");Files.createDirectories(photo.getParent());Files.write(photo,new byte[]{1,2,3});
            tx.executeWithoutResult(s->{Task task=bean(TaskRepository.class).findById(t).orElseThrow();task.setTaskStatus("complete");task.setAdminDong("Synthetic dong");task.setTaskCategory("test");task.setCompletedAt(LocalDateTime.now());TaskProgress p=bean(TaskProgressRepository.class).findById(pid).orElseThrow();p.setProgressStatus("complete");p.setCompletedAt(LocalDateTime.now());p.setFieldPhotos(List.of(Map.of("path",photo.toString(),"type","before","comment","before")));});
            ProjectService project=bean(ProjectService.class);CompiledReportService compiled=bean(CompiledReportService.class);
            long projectId=id(project.create(f.group,f.a,Map.of("name","Synthetic project")),"projectId");project.linkTasks(projectId,f.a,List.of(t));
            long rid=id(compiled.create(projectId,f.a,Map.of("title","Synthetic final","groupBy","adminDong")),"reportId");compiled.addItems(rid,f.a,List.of(pid));compiled.finalizeReport(rid,f.a);
            // Advance only the synthetic row's age; never change the system clock.
            db.update("update task_progress set created_at=? where progress_id=?",LocalDateTime.now(ZoneId.of("Asia/Seoul")).minusYears(2),pid);
            bean(ReportRetentionService.class).cleanup();String snapshot=write(compiled.getJson(rid,f.a));
            return result(snapshot.contains("synthetic.jpg")&&!Files.exists(photo),"finalReportRows",count("select count(*) from compiled_reports where report_id=?",rid),"sourceRecordRows",count("select count(*) from task_progress where progress_id=?",pid),"snapshotStillReferencesPhoto",snapshot.contains("synthetic.jpg"),"photoStillExists",Files.exists(photo));
        });
        run("D02_unwired_assignment_method_updates_only_one_owner",()->{
            if (Arrays.stream(GroupService.class.getDeclaredMethods()).noneMatch(method -> method.getName().equals("assignTask")))
                return Map.of("status","CONTROL_PASS","legacyAssignmentMethodRemoved",true);
            Fixture f=fixture();long t=task(f);GroupService.class.getMethod("assignTask",Long.class,Long.class,Long.class,Long.class).invoke(groups,f.group,t,f.a,f.b);
            long owner=db.queryForObject("select current_assignee_user_id from task where task_id=?",Long.class,t),assignee=db.queryForObject("select assignee_id from task_assignments where task_id=?",Long.class,t);
            return result(owner!=assignee,"taskOwner",owner,"assignmentOwner",assignee,"productionCallerFound",false,"scope","direct invocation of currently unwired service method");
        });
        run("CONTROL_invite_link_concurrent_join",()->{
            Fixture f=fixture();long uid=tx.execute(s->user().getUserId());var links=bean(GroupInviteLinkService.class);var created=links.create(f.group,f.a);String token=created.url().substring(created.url().lastIndexOf('/')+1);
            CountDownLatch go=new CountDownLatch(1);Future<Object>a=async("link-A",()->{await(go);return links.join(token,uid);}),b=async("link-B",()->{await(go);return links.join(token,uid);});go.countDown();Object ra=get(a),rb=get(b);
            long rows=count("select count(*) from group_members where group_id=? and user_id=?",f.group,uid),uses=count("select uses from group_invite_links where id=?",created.id());
            return Map.of("status",success(ra)&&success(rb)&&rows==1&&uses==1?"CONTROL_PASS":"CONTROL_FAIL","A",ra,"B",rb,"memberships",rows,"linkUses",uses);
        });
        run("R08_postgresql_first_boot_partial_index",()->Map.of("status","UNTESTED","reason","PostgreSQL/Docker engine unavailable; H2 cannot establish PostgreSQL partial-index behavior"));
    }
    public static void main(String[] args)throws Exception{
        Path root=Path.of(args[0]).toAbsolutePath();Files.createDirectories(root.resolve("uploads"));Files.createDirectories(root.resolve("reports"));
        SpringApplication app=new SpringApplication(Config.class);app.setWebApplicationType(WebApplicationType.NONE);
        try(var context=app.run("--spring.config.location=file:"+root.resolve("probe.properties").toUri().getPath(),
            "--spring.datasource.url=jdbc:h2:mem:designprobe;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=15000",
            "--spring.datasource.driver-class-name=org.h2.Driver","--spring.datasource.username=sa","--spring.datasource.password=",
            "--spring.jpa.hibernate.ddl-auto=create-drop","--spring.jpa.show-sql=false","--spring.main.banner-mode=off",
            "--spring.cloud.aws.parameterstore.enabled=false","--spring.cloud.aws.region.static=ap-northeast-2",
            "--fieldwork.upload.base-dir="+root.resolve("uploads"),"--fieldwork.ai.output-dir="+root.resolve("reports"),
            "--fieldwork.report-map.enabled=false","--fieldwork.auth.mail-from=","--kakao.rest-api-key=","--KAKAO_REST_API_KEY=",
            "--logging.level.root=WARN")){
            DesignReproduction probe=Boolean.getBoolean("design.regression")?new DesignRegression(context,root):new DesignReproduction(context,root);probe.probes();
        }
    }
}
