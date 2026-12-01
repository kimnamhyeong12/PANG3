package com.fieldwork.security;
import org.junit.jupiter.api.Test;
import com.fieldwork.controller.ApiExceptionHandler;
import com.fieldwork.controller.UnexpectedExceptionHandler;
import com.fieldwork.config.FieldworkProperties;
import com.fieldwork.service.FileStorageService;
import org.springframework.mock.web.MockMultipartFile;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import java.nio.file.Files;
import static org.junit.jupiter.api.Assertions.*;

class ReleaseHardeningTest {
    @TempDir Path root;
    @Test void unexpectedFailuresAndDatabaseMessagesDoNotExposePaths(){
        var message="SQL failed /app/ai/uploads/private.jpg";
        var result=new UnexpectedExceptionHandler().unexpected(new IllegalStateException(message));
        assertEquals(500,result.getStatusCode().value());assertFalse(result.getBody().toString().contains("/app/"));
        var existing=new ApiExceptionHandler().handleGroupRuntimeException(new org.springframework.dao.DataIntegrityViolationException(message));
        assertEquals(500,existing.getStatusCode().value());assertFalse(existing.getBody().toString().contains("SQL"));
        assertEquals(400,new ApiExceptionHandler().handleGroupRuntimeException(new IllegalArgumentException("시/군/구를 선택해 주세요.")).getStatusCode().value());
    }
    @Test void publicPhotoReferencesResolveOnlyWithinTheOwnedTask()throws Exception{
        var properties=new FieldworkProperties();properties.getUpload().setBaseDir(root.toString());
        var storage=new FileStorageService(properties);Files.createDirectories(root.resolve("1"));
        Path file=Files.writeString(root.resolve("1/photo.jpg"),"test");
        assertEquals(file.toString(),storage.resolveTaskFile(1L,"/api/files/1/photo.jpg"));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->storage.resolveTaskFile(2L,"/api/files/1/photo.jpg"));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->storage.resolveTaskFile(1L,"/api/files/1/../secret.jpg"));
    }
    @Test void recordResponsesDoNotExposeGeneratedOrLegacySourcePaths(){
        var properties=new FieldworkProperties();properties.getUpload().setBaseDir(root.toString());
        var task=new com.fieldwork.entity.Task();task.setTaskId(1L);
        var record=new com.fieldwork.entity.TaskProgress();record.setTask(task);record.setProgressStatus("working");
        record.setReportFilePath(root.resolve("private.hwpx").toString());
        record.setFieldPhotos(java.util.List.of(java.util.Map.of("uri",root.resolve("legacy.jpg").toString())));
        var service=new com.fieldwork.service.TaskProgressService(
            org.mockito.Mockito.mock(com.fieldwork.repository.TaskProgressRepository.class),
            org.mockito.Mockito.mock(com.fieldwork.service.TaskService.class),new FileStorageService(properties),
            org.mockito.Mockito.mock(com.fieldwork.service.AiReportService.class),
            org.mockito.Mockito.mock(org.springframework.transaction.PlatformTransactionManager.class));
        var response=service.toResponseMap(record,task);
        assertFalse(response.containsKey("reportFilePath"));
        assertFalse(response.toString().contains(root.toString()));
        assertTrue(response.toString().contains("/api/files/1/legacy.jpg"));
    }
}
