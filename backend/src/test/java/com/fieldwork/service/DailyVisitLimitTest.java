package com.fieldwork.service;

import com.fieldwork.entity.*;
import com.fieldwork.repository.*;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;
import java.nio.file.*;
import org.junit.jupiter.api.*;
import static org.junit.jupiter.api.Assertions.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.mock.web.MockMultipartFile;

@SpringBootTest(classes=ProjectReportServiceTest.TestConfig.class, properties={
    "spring.config.location=classpath:/auth-test.properties", "kakao.rest-api-key=", "KAKAO_REST_API_KEY=",
    "spring.datasource.url=jdbc:h2:mem:dailyvisits;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=20000",
    "fieldwork.report-map.enabled=false"})
@Import({TaskService.class, BulkLocationService.class, PhotoLocationService.class, FileStorageService.class, TaskTransferService.class})
class DailyVisitLimitTest {
    @MockitoBean GroupService groupService;
    @MockitoBean PushNotificationService notifications;
    @Autowired TaskService service;
    @Autowired BulkLocationService bulk;
    @Autowired PhotoLocationService photos;
    @Autowired TaskTransferService transfers;
    @Autowired LocationAssignmentRepository assignments;
    @Autowired TaskRepository tasks;
    @Autowired UserRepository users;
    @Autowired WorkGroupRepository groups;
    @Autowired GroupMemberRepository members;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactionManager;
    @Autowired TaskProgressRepository progressRows;

    @Test void competingFirstSavesConflictButExplicitNewVisitPreservesHistory() {
        long taskId = create("first-save");
        var progress = new TaskProgressService(progressRows, service, null, null, transactionManager);
        var tx = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        Map<String,Object> body = new HashMap<>(Map.of("taskId", taskId, "userId", actor.getUserId(),
                "requestKey", "first", "progressStatus", "working", "latitude", 35.1, "longitude", 129d));
        Map<String,Object> first = tx.execute(status -> {
            try { return progress.saveFromJson(body); } catch (Exception e) { throw new RuntimeException(e); }
        });
        body.put("requestKey", "competing-first");
        var conflict = assertThrows(org.springframework.web.server.ResponseStatusException.class, () ->
                tx.execute(status -> {
                    try { return progress.saveFromJson(body); }
                    catch (org.springframework.web.server.ResponseStatusException e) { throw e; }
                    catch (Exception e) { throw new RuntimeException(e); }
                }));
        assertEquals(409, conflict.getStatusCode().value());
        service.updateStatus(taskId, "pending");
        body.put("requestKey", "explicit-next-visit"); body.put("expectedLatestProgressId", first.get("progressId"));
        Map<String,Object> second = tx.execute(status -> {
            try { return progress.saveFromJson(body); } catch (Exception e) { throw new RuntimeException(e); }
        });
        assertNotEquals(first.get("progressId"), second.get("progressId"));
        assertTrue(progressRows.findById(((Number)first.get("progressId")).longValue()).isPresent());
    }
    static final Path uploads = Path.of("target", "daily-limit-"+UUID.randomUUID()).toAbsolutePath();
    @DynamicPropertySource static void properties(DynamicPropertyRegistry registry) { registry.add("fieldwork.upload.base-dir", uploads::toString); }
    User actor; WorkGroup group;
    @BeforeEach void setup() {
        actor=new User(); actor.setLoginId(UUID.randomUUID().toString());actor.setName("Synthetic");actor.setRole("USER");actor.setPassword("test");users.saveAndFlush(actor);
        group=new WorkGroup();group.setName("Synthetic");group.setLeader(actor);group.setPersonal(false);groups.saveAndFlush(group);
        var member=new GroupMember();member.setGroup(group);member.setUser(actor);member.setRole("LEADER");members.saveAndFlush(member);
    }
    Map<String,Object> body(String key) { return new HashMap<>(Map.of("userId",actor.getUserId(),"groupId",group.getGroupId(),"requestKey",key,"detailAddress","Synthetic visit","lat",35.1,"lng",129.0)); }
    long create(String key) { return ((Number)service.createFromFrontendBody(body(key)).get("taskId")).longValue(); }
    long count() { return tasks.countPlannedForDay(actor.getUserId(),TaskService.today()); }

    @Test void departedGroupDoesNotConsumePersonalDailyCapacity() {
        seed(10);
        members.deleteAll(members.findByGroupOrderByJoinedAtAsc(group));
        assertEquals(0, count());
        assertTrue(service.getForFrontend(actor.getUserId(), null).isEmpty());
    }

    @Test void rejectsNonFiniteCoordinatesAndUnknownStates() {
        for (double latitude : new double[]{999, Double.NaN, Double.POSITIVE_INFINITY}) {
            var input = body(UUID.randomUUID().toString()); input.put("lat", latitude);
            assertThrows(IllegalArgumentException.class, () -> service.createFromFrontendBody(input));
        }
        assertEquals(0, count());
        long id = create("valid");
        assertThrows(IllegalArgumentException.class, () -> service.updateStatus(id, "unknown-state"));
        assertEquals("pending", tasks.findById(id).orElseThrow().getTaskStatus());
    }

    @Test void scheduledSummaryReadsDetachedTasksAndSendsCorrectCount() {
        seed(3);
        HolidayService holiday = org.mockito.Mockito.mock(HolidayService.class);
        org.mockito.Mockito.when(holiday.isBusinessDay(org.mockito.ArgumentMatchers.any())).thenReturn(true);
        new NotificationScheduler(assignments, notifications, holiday).sendMorningSummaries();
        org.mockito.Mockito.verify(notifications).sendToUser(org.mockito.ArgumentMatchers.eq(actor.getUserId()),
                org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.argThat(data -> Integer.valueOf(3).equals(data.get("todayCount"))));
    }
    void seed(int n) {for(int i=0;i<n;i++)create("seed-"+i);}
    com.fieldwork.dto.BulkLocationRequest batch(int n, String key) {
        var rows=new ArrayList<com.fieldwork.dto.BulkLocationRequest.Row>();
        for(int i=0;i<n;i++)rows.add(new com.fieldwork.dto.BulkLocationRequest.Row(i+1,null,"35.1","129.0","Synthetic address",null,"Visit "+i));
        return new com.fieldwork.dto.BulkLocationRequest(actor.getUserId(),group.getGroupId(),rows,key);
    }
    @Test void fourPlusSevenRejectedAsWholeThenSixAcceptedAndReplayed() {
        seed(4);assertThrows(IllegalArgumentException.class,()->bulk.importLocations(batch(7,"seven")));assertEquals(4,count());
        var first=bulk.importLocations(batch(6,"six"));assertEquals(6,first.get("savedCount"));assertEquals(10,count());
        assertEquals(first.get("savedTaskIds"),bulk.importLocations(batch(6,"six")).get("savedTaskIds"));assertEquals(10,count());
    }
    @Test void completionCountsAndRetryDoesNotConsumeAnExtraSlot() {
        seed(10);long id=create("seed-0");service.updateStatus(id,"complete");assertEquals(10,count());
        assertEquals(id,create("seed-0"));assertThrows(IllegalArgumentException.class,()->create("eleven"));
    }
    @Test void capacityIsSharedAcrossGroupsAndCompletedTasksCannotMoveOutToFreeSlots() {
        seed(10);var second=new WorkGroup();second.setName("Other");second.setLeader(actor);groups.saveAndFlush(second);
        var m=new GroupMember();m.setGroup(second);m.setUser(actor);m.setRole("LEADER");members.saveAndFlush(m);
        var input=body("other-group");input.put("groupId",second.getGroupId());
        assertThrows(IllegalArgumentException.class,()->service.createFromFrontendBody(input));
        long id=create("seed-0");service.updateStatus(id,"complete");
        assertThrows(IllegalArgumentException.class,()->service.scheduleTasks(actor.getUserId(),List.of(id),TaskService.today().plusDays(1)));
    }
    @Test void backlogSchedulingIsAtomicAndDifferentDaysHaveIndependentCapacity() {
        seed(9);var a=body("old-a");a.put("scheduledDate",TaskService.today().minusDays(1).toString());
        var b=body("old-b");b.put("scheduledDate",TaskService.today().minusDays(1).toString());
        long first=((Number)service.createFromFrontendBody(a).get("taskId")).longValue(),second=((Number)service.createFromFrontendBody(b).get("taskId")).longValue();
        assertThrows(IllegalArgumentException.class,()->service.scheduleTasks(actor.getUserId(),List.of(first,second),TaskService.today()));assertEquals(9,count());
        service.scheduleTasks(actor.getUserId(),List.of(first),TaskService.today());assertEquals(10,count());
        service.scheduleTasks(actor.getUserId(),List.of(first),TaskService.today());assertEquals(10,count());
        assertEquals(TaskService.today().minusDays(1),tasks.findById(second).orElseThrow().getScheduledDate());
    }
    @Test void twoConcurrentRegistrationsCannotClaimTheLastSlotTwice() throws Exception {
        seed(9);var pool=Executors.newFixedThreadPool(2);var go=new CountDownLatch(1);
        try {
            var jobs=new ArrayList<Future<Boolean>>();for(int i=0;i<2;i++){final int number=i;jobs.add(pool.submit(()->{go.await();try{create("race-"+number);return true;}catch(IllegalArgumentException limit){return false;}}));}
            go.countDown();int successes=0;for(var job:jobs)if(job.get(30,TimeUnit.SECONDS))successes++;
            assertEquals(1,successes);assertEquals(10,count());
        } finally {pool.shutdownNow();}
    }
    @Test void concurrentBatchesAdmitOnlyOneWholeBatch() throws Exception {
        seed(4);var pool=Executors.newFixedThreadPool(2);var go=new CountDownLatch(1);
        try {
            var jobs=new ArrayList<Future<Boolean>>();for(int i=0;i<2;i++){final int number=i;jobs.add(pool.submit(()->{go.await();try{bulk.importLocations(batch(6,"batch-"+number));return true;}catch(IllegalArgumentException limit){return false;}}));}
            go.countDown();int successes=0;for(var job:jobs)if(job.get(30,TimeUnit.SECONDS))successes++;
            assertEquals(1,successes);assertEquals(10,count());
        } finally {pool.shutdownNow();}
    }
    byte[] jpeg() throws Exception {
        var output=new java.io.ByteArrayOutputStream();javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(4,4,java.awt.image.BufferedImage.TYPE_INT_RGB),"jpg",output);return output.toByteArray();
    }
    long fileCount() throws Exception { if(!Files.exists(uploads))return 0;try(var paths=Files.walk(uploads)){return paths.filter(Files::isRegularFile).count();} }
    @Test void photoBatchCapacityFailureWritesNeitherTasksNorPhotos() throws Exception {
        seed(4);long before=fileCount();var input=new ArrayList<PhotoLocationService.PhotoInput>();var files=new ArrayList<org.springframework.web.multipart.MultipartFile>();
        for(int i=0;i<7;i++){input.add(new PhotoLocationService.PhotoInput("Photo "+i,35.1,129.0,"",null));files.add(new MockMultipartFile("photos","a.jpg","image/jpeg",jpeg()));}
        assertThrows(IllegalArgumentException.class,()->photos.createBatch(actor.getUserId(),group.getGroupId(),input,files,"photo-overflow"));
        assertEquals(4,count());assertEquals(before,fileCount());
    }
    @Test void photoBatchRollsBackFilesAndRowsWhenLaterPhotoIsInvalid() throws Exception {
        long before=fileCount();var input=List.of(new PhotoLocationService.PhotoInput("Good",35.1,129.0,"",null),new PhotoLocationService.PhotoInput("Bad",35.1,129.0,"",null));
        var files=List.<org.springframework.web.multipart.MultipartFile>of(new MockMultipartFile("photos","a.jpg","image/jpeg",jpeg()),new MockMultipartFile("photos","bad.exe","application/octet-stream",new byte[]{1}));
        assertThrows(Exception.class,()->photos.createBatch(actor.getUserId(),group.getGroupId(),input,files,"bad-photo"));
        assertEquals(0,count());assertEquals(before,fileCount());
    }
    @Test void successfulPhotoBatchCanReplayAtCapacity() throws Exception {
        seed(8);var input=List.of(new PhotoLocationService.PhotoInput("One",35.1,129.0,"",null),new PhotoLocationService.PhotoInput("Two",35.1,129.0,"",null));
        var files=List.<org.springframework.web.multipart.MultipartFile>of(new MockMultipartFile("photos","a.jpg","image/jpeg",jpeg()),new MockMultipartFile("photos","b.jpg","image/jpeg",jpeg()));
        var first=photos.createBatch(actor.getUserId(),group.getGroupId(),input,files,"two-photos");long before=fileCount();
        assertEquals(first,photos.createBatch(actor.getUserId(),group.getGroupId(),input,files,"two-photos"));assertEquals(10,count());assertEquals(before,fileCount());
    }
    @Test void transferAdmissionSharesTheRecipientLimitAndCanRetryAfterFreeingSpace() {
        var recipient=new User();recipient.setLoginId(UUID.randomUUID().toString());recipient.setName("Recipient");recipient.setRole("USER");recipient.setPassword("test");users.saveAndFlush(recipient);
        var membership=new GroupMember();membership.setGroup(group);membership.setUser(recipient);membership.setRole("MEMBER");members.saveAndFlush(membership);
        long removable=0;
        for(int i=0;i<9;i++){var input=body("recipient-"+i);input.put("userId",recipient.getUserId());long id=((Number)service.createFromFrontendBody(input).get("taskId")).longValue();if(i==0)removable=id;}
        long one=create("send-one"),two=create("send-two");
        long request=((Number)transfers.create(group.getGroupId(),actor.getUserId(),recipient.getUserId(),List.of(one,two),null,null,null).get("id")).longValue();
        assertThrows(IllegalArgumentException.class,()->transfers.respond(group.getGroupId(),request,recipient.getUserId(),true));
        assertEquals(actor.getUserId(),tasks.findById(one).orElseThrow().getCurrentAssignee().getUserId());
        service.deletePendingTask(removable);
        assertEquals("ACCEPTED",transfers.respond(group.getGroupId(),request,recipient.getUserId(),true).get("status"));
        assertEquals(10,tasks.countPlannedForDay(recipient.getUserId(),TaskService.today()));
        assertEquals("ACCEPTED",transfers.respond(group.getGroupId(),request,recipient.getUserId(),true).get("status"));
    }
    @Test void legacyAssignmentsCountForTheirEffectiveOwner() {
        var creator=new User();creator.setLoginId(UUID.randomUUID().toString());creator.setName("Old creator");creator.setRole("USER");creator.setPassword("test");users.saveAndFlush(creator);
        var task=new Task();task.setCreatedBy(creator);task.setGroup(group);task.setTaskStatus("pending");
        // This fixture represents today's legacy assignment, independent of the runner's timezone.
        task.setWorkDate(TaskService.today());task.setScheduledDate(TaskService.today());tasks.saveAndFlush(task);
        var assignment=new LocationAssignment();assignment.setTask(task);assignment.setGroup(group);assignment.setAssignee(actor);assignment.setAssignedBy(creator);assignments.saveAndFlush(assignment);
        assertEquals(1,count());assertEquals(0,tasks.countPlannedForDay(creator.getUserId(),TaskService.today()));
    }
}
