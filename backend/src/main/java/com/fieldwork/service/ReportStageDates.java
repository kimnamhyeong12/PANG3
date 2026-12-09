package com.fieldwork.service;

import com.fieldwork.entity.TaskProgress;
import org.springframework.web.multipart.MultipartFile;
import java.time.*;
import java.util.*;

/** Date-only work labels, not elapsed processing time. Historical missing dates stay unknown. */
public final class ReportStageDates {
    private static final ZoneId SEOUL=ZoneId.of("Asia/Seoul");
    public static final List<String> TYPES=List.of("before","during","after");
    public static final List<String> LABELS=List.of("작업 전","작업 중","작업 후");
    private ReportStageDates() {}
    public static void stampPhoto(Map<String,Object> photo,MultipartFile source) {
        photo.put("recordedAt",Instant.now().toString());
        if(source==null) return;
        try(var input=source.getInputStream()) {
            var metadata=com.drew.imaging.ImageMetadataReader.readMetadata(input);
            var exif=metadata.getFirstDirectoryOfType(com.drew.metadata.exif.ExifSubIFDDirectory.class);
            String raw=exif==null?null:exif.getString(com.drew.metadata.exif.ExifSubIFDDirectory.TAG_DATETIME_ORIGINAL);
            if(raw!=null && raw.length()>=10) photo.put("capturedOn",LocalDate.parse(raw.substring(0,10).replace(':','-')).toString());
        } catch(Exception ignored) { /* No EXIF: the separately recorded upload date remains available. */ }
    }
    public static String photoDay(Map<String,Object> photo) {
        try { if(photo.get("capturedOn")!=null) return LocalDate.parse(photo.get("capturedOn").toString()).toString(); }
        catch(RuntimeException ignored) {}
        try { return Instant.parse(Objects.toString(photo.get("recordedAt"),"")).atZone(SEOUL).toLocalDate().toString(); }
        catch(RuntimeException ignored) { return null; }
    }
    public static Map<String,String> of(TaskProgress record) {
        Map<String,String> result=new LinkedHashMap<>();
        if(record.getWorkStageDates()!=null) result.putAll(record.getWorkStageDates());
        if(record.getCompletedAt()!=null) result.putIfAbsent("after",record.getCompletedAt().toLocalDate().toString());
        var photos=record.getFieldPhotos();
        Map<String,SortedSet<String>> days=new HashMap<>();
        for(int i=0;photos!=null && i<photos.size();i++) {
            String type=PhotoSlots.typeOf(photos.get(i),i),date=photoDay(photos.get(i));
            if(TYPES.contains(type) && date!=null) days.computeIfAbsent(type,k->new TreeSet<>()).add(date);
        }
        days.forEach((type,values)->result.put(type,values.first().equals(values.last())?values.first():values.first()+" ~ "+values.last()));
        return result;
    }
    public static void recordCurrentStage(TaskProgress record) {
        recordCurrentStage(record,null);
    }
    public static void recordCurrentStage(TaskProgress record,String previousStatus) {
        var dates=new LinkedHashMap<>(of(record));
        String type=switch(Objects.toString(record.getProgressStatus(),"")) {
            case "pending" -> "before"; case "working" -> "during"; case "complete" -> "after"; default -> "";
        };
        if(!type.isEmpty() && (record.getCreatedAt()==null || !Objects.equals(previousStatus,record.getProgressStatus())))
            dates.putIfAbsent(type,LocalDate.now(SEOUL).toString());
        record.setWorkStageDates(dates);
    }
    public static String label(Map<String,?> dates,String type) {
        int index=TYPES.indexOf(type);
        return (index<0?"현장사진":LABELS.get(index))+"("+Objects.toString(dates.get(type),"날짜 미기록")+")";
    }
}
