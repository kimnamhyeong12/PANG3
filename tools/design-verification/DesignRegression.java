package designprobe;

import com.fieldwork.entity.*;
import com.fieldwork.repository.*;
import com.fieldwork.service.*;
import java.nio.file.*;
import java.nio.file.attribute.FileTime;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** Post-fix assertions: gates schedule real transactions without replacing their results. */
public class DesignRegression extends DesignReproduction {
    DesignRegression(ConfigurableApplicationContext c,Path root){super(c,root);}
    Map<String,Object> pass(boolean ok,Object...pairs){Map<String,Object> m=new LinkedHashMap<>();m.put("status",ok?"REGRESSION_PASS":"REGRESSION_FAIL");for(int i=0;i<pairs.length;i+=2)m.put(pairs[i].toString(),pairs[i+1]);return m;}
    Map<String,Object> keyed(Map<String,Object> body,String key){Map<String,Object> m=new HashMap<>(body);m.put("requestKey",key);return m;}
    List<Object> together(Callable<?> action)throws Exception{
        CountDownLatch go=new CountDownLatch(1);Future<Object>a=async("parallel-A",()->{await(go);return action.call();}),b=async("parallel-B",()->{await(go);return action.call();});go.countDown();return List.of(get(a),get(b));
    }
    boolean equalSuccess(List<Object> pair){return success(pair.get(0))&&success(pair.get(1))&&pair.get(0).equals(pair.get(1));}
    @Override void probes(){
        run("D02_legacy_assignment_entry_points_removed",()->pass(
            Arrays.stream(GroupService.class.getDeclaredMethods()).noneMatch(method -> Set.of("assignTask","assignTasksBulk","unassignTask").contains(method.getName())),
            "legacyEntryPointsRemoved",true));
        run("R01_task_replay_conflict_and_explicit_new_visit",()->{
            Fixture f=fixture();var body=keyed(location(f),"task-operation-1");long a=id(tasks.createFromFrontendBody(body),"taskId"),b=id(tasks.createFromFrontendBody(body),"taskId");
            var changed=new HashMap<>(body);changed.put("detailAddress","changed");boolean conflict=false;try{tasks.createFromFrontendBody(changed);}catch(org.springframework.web.server.ResponseStatusException e){conflict=e.getStatusCode().value()==409;}
            long fresh=id(tasks.createFromFrontendBody(keyed(location(f),"task-operation-2")),"taskId");
            return pass(a==b&&fresh!=a&&conflict&&count("select count(*) from task where group_id=?",f.group())==2,"sameId",a==b,"changedPayloadRejected",conflict,"explicitNewVisitId",fresh);
        });
        run("R01_task_concurrent_replay",()->{
            Fixture f=fixture();var body=keyed(location(f),"parallel-task");List<Object> pair=together(()->id(tasks.createFromFrontendBody(body),"taskId"));
            return pass(equalSuccess(pair)&&count("select count(*) from task where group_id=?",f.group())==1,"responses",pair);
        });
        run("R01_bulk_row_replay",()->{
            Fixture f=fixture();var request=new com.fieldwork.dto.BulkLocationRequest(f.a(),f.group(),List.of(new com.fieldwork.dto.BulkLocationRequest.Row(1,"Synthetic","35.2","129.1",null,"Bulk",null)),"bulk-operation");
            Object a=bean(BulkLocationService.class).importLocations(request),b=bean(BulkLocationService.class).importLocations(request);
            return pass(a.equals(b)&&count("select count(*) from task where group_id=?",f.group())==1,"first",a,"replay",b);
        });
        run("R01_photo_concurrent_replay",()->{
            Fixture f=fixture();byte[] photo=Files.readAllBytes(Path.of("web/scripts/fixtures/gps.jpg"));
            var pair=together(()->bean(PhotoLocationService.class).create(f.a(),f.group(),"Photo",35.2,129.1,
                    new org.springframework.mock.web.MockMultipartFile("photo","gps.jpg","image/jpeg",photo),"Address",null,"photo-operation"));
            long files;try(var paths=Files.walk(runtime.resolve("uploads"))){files=paths.filter(Files::isRegularFile).filter(p->p.getParent().getFileName().toString().matches("[0-9]+")).count();}
            return pass(equalSuccess(pair)&&count("select count(*) from task where group_id=?",f.group())==1
                    &&count("select count(*) from task_progress p join task t on t.task_id=p.task_id where t.group_id=?",f.group())==1,
                    "responses",pair,"oneVisitAndRecord",true,"totalTaskFiles",files);
        });
        run("R02_json_creation_replay_and_history",()->{
            Fixture f=fixture();long t=task(f);var body=keyed(record(t,f.a()),"record-operation");var a=records.saveFromJson(body);var b=records.saveFromJson(body);
            List<Object> pair=together(()->id(records.saveFromJson(body),"progressId"));var fresh=records.saveFromJson(keyed(record(t,f.a()),"new-visit-record"));
            var edit=new HashMap<>(body);edit.put("progressId",fresh.get("progressId"));edit.put("expectedRevision",fresh.get("revision"));edit.put("mainComment","edited");records.saveFromJson(edit);
            boolean stale=false;try{records.saveFromJson(edit);}catch(IllegalArgumentException e){stale=true;}
            return pass(a.get("progressId").equals(b.get("progressId"))&&equalSuccess(pair)&&count("select count(*) from task_progress where task_id=?",t)==2&&stale,"sameProgressId",a.get("progressId"),"parallelResponses",pair,"historyRows",2,"staleRevisionRejected",stale);
        });
        run("R02_multipart_creation_replay",()->{
            Fixture f=fixture();long t=task(f);var request=new org.springframework.mock.web.MockMultipartHttpServletRequest();request.addHeader("Idempotency-Key","multipart-operation");request.setParameter("taskId",Long.toString(t));request.setParameter("userId",Long.toString(f.a()));request.setParameter("mainComment","same submission");request.setParameter("progressStatus","working");
            var a=records.saveFromMultipart(request);var b=records.saveFromMultipart(request);
            return pass(a.get("progressId").equals(b.get("progressId"))&&count("select count(*) from task_progress where task_id=?",t)==1,"progressIds",List.of(a.get("progressId"),b.get("progressId")));
        });
        run("R03_concurrent_leave_preserves_last_member",()->{
            Fixture f=fixture();CountDownLatch firstRead=new CountDownLatch(1),resume=new CountDownLatch(1),secondStarted=new CountDownLatch(1);
            HOOKS.put("groupMemberRepository.findByGroupOrderByJoinedAtAsc",(args,result)->{if(Thread.currentThread().getName().endsWith("leave-A")){firstRead.countDown();await(resume);}});
            Future<Object>a=async("leave-A",()->groups.leaveGroup(f.group(),f.a(),"probe-password"));Object ra,rb;boolean waited;
            try{await(firstRead);Future<Object>b=async("leave-B",()->{secondStarted.countDown();return groups.leaveGroup(f.group(),f.b(),"probe-password");});await(secondStarted);Thread.sleep(120);waited=!b.isDone();resume.countDown();ra=get(a);rb=get(b);}finally{resume.countDown();}
            long left=count("select count(*) from group_members where group_id=?",f.group()),leader=count("select count(*) from group_members m join work_groups g on g.group_id=m.group_id and g.leader_id=m.user_id where g.group_id=?",f.group());
            return pass(waited&&success(ra)&&!success(rb)&&left==1&&leader==1,"secondWaitedForLock",waited,"A",ra,"B",rb,"remainingMembers",left,"leaderMembership",leader);
        });
        run("R04_save_and_transfer_are_serialized",()->{
            Fixture f=fixture();long t=task(f);long request=id(transfers.create(f.group(),f.a(),f.b(),List.of(t),null,null,null),"id");CountDownLatch validated=new CountDownLatch(1),resume=new CountDownLatch(1),started=new CountDownLatch(1);
            HOOKS.put("taskService.requireEditor",(args,result)->{if(Thread.currentThread().getName().endsWith("save-old")){validated.countDown();await(resume);}});
            Future<Object>save=async("save-old",()->records.saveFromJson(keyed(record(t,f.a()),"saving")));Object saved,accepted;boolean waited;
            try{await(validated);Future<Object>transfer=async("transfer",()->{started.countDown();return transfers.respond(f.group(),request,f.b(),true);});await(started);Thread.sleep(120);waited=!transfer.isDone();resume.countDown();saved=get(save);accepted=get(transfer);}finally{resume.countDown();HOOKS.clear();}
            boolean rejected=false;try{records.saveFromJson(keyed(record(t,f.a()),"after-transfer"));}catch(org.springframework.web.server.ResponseStatusException e){rejected=e.getStatusCode().value()==403;}
            long owner=db.queryForObject("select current_assignee_user_id from task where task_id=?",Long.class,t),assignee=db.queryForObject("select assignee_id from task_assignments where task_id=?",Long.class,t);
            return pass(waited&&success(saved)&&success(accepted)&&owner==f.b()&&assignee==f.b()&&rejected,"transferWaited",waited,"taskOwner",owner,"assignmentOwner",assignee,"expectedOwner",f.b(),"oldOwnerSaveRejected",rejected);
        });
        run("R05_delete_requires_transfer_resolution",()->{
            Fixture f=fixture();long t=task(f);long request=id(transfers.create(f.group(),f.a(),f.b(),List.of(t),null,null,null),"id");boolean blocked=false;try{tasks.deletePendingTask(t);}catch(org.springframework.web.server.ResponseStatusException e){blocked=e.getStatusCode().value()==409;}
            long before=count("select count(*) from task where task_id=?",t);transfers.respond(f.group(),request,f.b(),false);tasks.deletePendingTask(t);
            return pass(blocked&&before==1&&count("select count(*) from task where task_id=?",t)==0&&count("select count(*) from task_transfer_requests where id=? and status='PENDING'",request)==0,"pendingDeleteBlocked",blocked,"deletedAfterRejection",true);
        });
        run("R06_support_concurrent_same_result",()->{
            Fixture f=fixture();String key=UUID.randomUUID().toString();var pair=together(()->bean(SupportInquiryService.class).send(f.a(),"probe@example.test","Synthetic","Content","test","test","기타",key));
            return pass(equalSuccess(pair)&&count("select count(*) from support_inquiries where user_id=? and request_key=?",f.a(),key)==1,"responses",pair);
        });
        run("R06_facility_concurrent_same_result",()->{
            Fixture f=fixture();String key=UUID.randomUUID().toString();byte[] photo=Files.readAllBytes(Path.of("web/scripts/fixtures/gps.jpg"));var input=new FacilityRegistryService.Input("Synthetic","test","Address","",LocalDate.now(ZoneId.of("Asia/Seoul")).toString(),"",key,true);
            var pair=together(()->bean(FacilityRegistryService.class).submit(f.a(),input,new org.springframework.mock.web.MockMultipartFile("photo","gps.jpg","image/jpeg",photo),null));
            long files;try(var paths=Files.list(runtime.resolve("uploads/facility-evidence/"+f.a()))){files=paths.count();}
            return pass(equalSuccess(pair)&&count("select count(*) from facility_applications where user_id=? and request_key=?",f.a(),key)==1&&files==1,"responses",pair,"files",files);
        });
        run("R06_legacy_invitation_concurrent_same_result",()->{
            Fixture f=fixture();long uid=tx.execute(s->user().getUserId());long invite=tx.execute(s->{GroupInvitation i=new GroupInvitation();i.setGroup(bean(WorkGroupRepository.class).findById(f.group()).orElseThrow());i.setInviter(bean(UserRepository.class).findById(f.a()).orElseThrow());i.setInvitee(bean(UserRepository.class).findById(uid).orElseThrow());i.setStatus("PENDING");return bean(GroupInvitationRepository.class).saveAndFlush(i).getInvitationId();});
            var pair=together(()->id(groups.acceptInvitation(invite,uid),"groupId"));return pass(equalSuccess(pair)&&count("select count(*) from group_members where group_id=? and user_id=?",f.group(),uid)==1,"responses",pair);
        });
        run("R07_personal_recovery_single_workspace",()->{
            long uid=tx.execute(s->user().getUserId());var pair=together(()->groups.getUserGroups(uid));long rows=count("select count(*) from work_groups where leader_id=? and is_personal=true",uid);
            return pass(success(pair.get(0))&&success(pair.get(1))&&rows==1,"workspaceCount",rows);
        });
        run("D01_final_assets_survive_until_last_final_removed",()->{
            Fixture f=fixture();long t=task(f);long pid=id(records.saveFromJson(keyed(record(t,f.a()),"final-source")),"progressId");Path photo=runtime.resolve("uploads/"+t+"/synthetic.jpg");Files.createDirectories(photo.getParent());Files.copy(Path.of("web/scripts/fixtures/gps.jpg"),photo);Files.setLastModifiedTime(photo,FileTime.from(Instant.now().minus(Duration.ofDays(2))));
            tx.executeWithoutResult(s->{Task task=bean(TaskRepository.class).findById(t).orElseThrow();task.setTaskStatus("complete");task.setAdminDong("Synthetic dong");task.setTaskCategory("test");task.setCompletedAt(LocalDateTime.now());TaskProgress p=bean(TaskProgressRepository.class).findById(pid).orElseThrow();p.setProgressStatus("complete");p.setCompletedAt(LocalDateTime.now());p.setFieldPhotos(List.of(Map.of("path",photo.toString(),"type","before","comment","before")));});
            var projects=bean(ProjectService.class);var reports=bean(CompiledReportService.class);List<Long> ids=new ArrayList<>();
            for(int i=0;i<2;i++){long p=id(projects.create(f.group(),f.a(),Map.of("name","Final project "+i)),"projectId");ids.add(p);projects.linkTasks(p,f.a(),List.of(t));long r=id(reports.create(p,f.a(),Map.of("title","Final report","groupBy","adminDong")),"reportId");reports.addItems(r,f.a(),List.of(pid));reports.finalizeReport(r,f.a());}
            db.update("update task_progress set created_at=? where progress_id=?",LocalDateTime.now(ZoneId.of("Asia/Seoul")).minusYears(2),pid);bean(ReportRetentionService.class).cleanup();boolean retained=Files.exists(photo)&&count("select count(*) from task_progress where progress_id=?",pid)==0;
            projects.delete(ids.get(0),f.a());bean(ReportRetentionService.class).cleanup();boolean secondKeeps=Files.exists(photo);
            projects.delete(ids.get(1),f.a());bean(ReportRetentionService.class).cleanup();boolean removed=!Files.exists(photo);
            return pass(retained&&secondKeeps&&removed,"retainedAfterSourceExpiry",retained,"retainedForSecondFinal",secondKeeps,"releasedAfterLastFinalDeleted",removed);
        });
        run("HTTP_creation_requires_key_and_accepts_header_replay",()->{
            Fixture f=fixture();var mvc=MockMvcBuilders.standaloneSetup(new com.fieldwork.controller.LocationController(tasks)).build();SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(f.a(),null,List.of()));
            try{String body=write(location(f));int missing=mvc.perform(post("/api/locations").contentType("application/json").content(body)).andReturn().getResponse().getStatus();
                String a=mvc.perform(post("/api/locations").header("Idempotency-Key","http-operation").contentType("application/json").content(body)).andReturn().getResponse().getContentAsString();
                String b=mvc.perform(post("/api/locations").header("Idempotency-Key","http-operation").contentType("application/json").content(body)).andReturn().getResponse().getContentAsString();
                long first=json.readTree(a).path("taskId").asLong(),second=json.readTree(b).path("taskId").asLong();return pass(missing==400&&first>0&&first==second,"missingKeyStatus",missing,"taskIds",List.of(first,second));
            }finally{SecurityContextHolder.clearContext();}
        });
    }
}
