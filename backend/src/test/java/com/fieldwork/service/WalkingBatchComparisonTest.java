package com.fieldwork.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestTemplate;
import static org.junit.jupiter.api.Assertions.*;

/** Reproducible synthetic comparison. Calls the production collector; never calls a provider. */
class WalkingBatchComparisonTest {
    enum Method { NO_CACHE_SINGLE, CACHE_SINGLE, CACHE_FIXED_ORDER_VIA, CACHE_FIRST_FIT_TRAIL, CACHE_EULER_REFERENCE, PANG3 }
    record Edge(int from, int to) {}
    record Step(String name, int origin, List<Integer> visits, Integer home) {}
    record Scenario(String name, int seed, List<Step> steps, Set<Edge> initialCache) {}
    final List<Map<String,Object>> rows = new ArrayList<>();
    final ExecutorService workers = Executors.newFixedThreadPool(4);

    static Map<String,Object> point(int id) {
        return Map.of("id", String.valueOf(id), "lat", 35.0, "lng", 129.0 + id * .001);
    }
    static int id(Map<String,Object> p) {
        return (int)Math.round((Double.parseDouble(p.get("lng").toString())-129.0)*1000);
    }
    static double seconds(Edge e) { return 1000 + 13*e.from + 7*e.to + Math.abs(e.from-e.to)*3; }
    static List<Integer> visits(int n) { List<Integer> v=new ArrayList<>();for(int i=1;i<=n;i++)v.add(i);return v; }
    static List<Edge> required(Step step) {
        List<Integer> from=new ArrayList<>();from.add(step.origin);from.addAll(step.visits);
        List<Integer> to=new ArrayList<>(step.visits);if(step.home!=null)to.add(step.home);
        Set<Edge> edges=new LinkedHashSet<>();
        for(int a:from)for(int b:to)if(a!=b)edges.add(new Edge(a,b));
        return new ArrayList<>(edges);
    }
    static String key(Edge e) { return VisitDurationCache.legKey(point(e.from),point(e.to)); }

    static class Provider extends KakaoWalkingClient {
        final List<List<Integer>> calls=Collections.synchronizedList(new ArrayList<>());
        final Map<Edge,Double> stored=new ConcurrentHashMap<>();
        @Override public List<Double> durations(List<Map<String,Object>> points,String unused) {
            List<Integer> path=points.stream().map(WalkingBatchComparisonTest::id).toList();
            assertTrue(path.size()>=2 && path.size()<=7,"provider limit: max six legs");
            assertNotEquals(path.get(0),path.get(path.size()-1),"closed start/end rejected in this model");
            calls.add(path);
            List<Double> result=new ArrayList<>();
            for(int i=1;i<path.size();i++) {
                assertNotEquals(path.get(i-1),path.get(i),"no zero-length synthetic legs");
                Edge e=new Edge(path.get(i-1),path.get(i));double value=seconds(e);
                result.add(value);stored.put(e,value);
            }
            return result;
        }
        void clearCalls(){calls.clear();}
    }

    static List<List<Integer>> singles(List<Edge> missing) {
        return missing.stream().map(e->List.of(e.from,e.to)).toList();
    }
    // Fixed input order, up to six actual route legs. Connecting legs count as real work.
    static List<List<Integer>> fixedOrder(List<Edge> missing) {
        List<List<Integer>> batches=new ArrayList<>();List<Integer> path=new ArrayList<>();
        for(Edge e:missing) {
            List<Integer> candidate=new ArrayList<>(path);
            if(candidate.isEmpty())candidate.add(e.from);
            else if(candidate.get(candidate.size()-1)!=e.from)candidate.add(e.from);
            candidate.add(e.to);
            if(candidate.size()>7 || candidate.get(0).equals(candidate.get(candidate.size()-1))) {
                if(path.size()>1)batches.add(List.copyOf(path));
                path=new ArrayList<>(List.of(e.from,e.to));
            } else path=candidate;
        }
        if(path.size()>1)batches.add(List.copyOf(path));return batches;
    }
    // A strong ordinary baseline: repeatedly start at the first remaining edge and extend it.
    // Unlike PANG3, this does not choose the starting node by degree imbalance.
    static List<List<Integer>> firstFit(List<Edge> missing) {
        List<Edge> left=new ArrayList<>(missing);List<List<Integer>> result=new ArrayList<>();
        while(!left.isEmpty()) {
            Edge first=left.remove(0);List<Integer> path=new ArrayList<>(List.of(first.from,first.to));
            while(path.size()<7) {
                int at=path.get(path.size()-1),start=path.get(0);Edge next=null;
                for(Edge edge:left)if(edge.from==at && edge.to!=start){next=edge;break;}
                if(next==null)break;left.remove(next);path.add(next.to);
            }
            result.add(path);
        }
        return result;
    }

    // Textbook Hierholzer reference: balance directed degrees with an artificial hub,
    // obtain Euler walks, remove artificial edges, then apply the same provider limits.
    // This is a comparison implementation, not a proposed PANG3 improvement or invention.
    static List<List<Integer>> eulerReference(List<Edge> missing) {
        Map<Integer,Deque<Integer>> graph=new LinkedHashMap<>();Map<Integer,Integer> balance=new LinkedHashMap<>();
        for(Edge edge:missing) {
            graph.computeIfAbsent(edge.from,k->new ArrayDeque<>()).add(edge.to);
            graph.computeIfAbsent(edge.to,k->new ArrayDeque<>());
            balance.merge(edge.from,1,Integer::sum);balance.merge(edge.to,-1,Integer::sum);
        }
        int hub=-1000;
        for(var entry:balance.entrySet()) {
            int delta=entry.getValue(),node=entry.getKey();
            for(int i=0;i<Math.abs(delta);i++) {
                if(delta>0)graph.computeIfAbsent(hub,k->new ArrayDeque<>()).add(node);
                else graph.get(node).add(hub);
            }
        }
        List<List<Integer>> trails=new ArrayList<>();
        while(graph.values().stream().anyMatch(q->!q.isEmpty())) {
            int start=graph.containsKey(hub)&&!graph.get(hub).isEmpty()?hub:
                graph.entrySet().stream().filter(e->!e.getValue().isEmpty()).findFirst().orElseThrow().getKey();
            Deque<Integer> stack=new ArrayDeque<>();List<Integer> circuit=new ArrayList<>();stack.push(start);
            while(!stack.isEmpty()) {
                int at=stack.peek();Deque<Integer> outgoing=graph.get(at);
                if(outgoing!=null&&!outgoing.isEmpty())stack.push(outgoing.removeFirst());else circuit.add(stack.pop());
            }
            Collections.reverse(circuit);List<Integer> trail=new ArrayList<>();
            for(int node:circuit) {
                if(node==hub) {if(trail.size()>1)trails.add(trail);trail=new ArrayList<>();}
                else trail.add(node);
            }
            if(trail.size()>1)trails.add(trail);
        }
        List<List<Integer>> result=new ArrayList<>();
        for(List<Integer> trail:trails)for(int offset=0;offset<trail.size()-1;) {
            int end=Math.min(offset+6,trail.size()-1);
            while(end>offset+1&&trail.get(offset).equals(trail.get(end)))end--;
            result.add(List.copyOf(trail.subList(offset,end+1)));offset=end;
        }
        return result;
    }

    void run(Scenario scenario,Method method) {
        VisitDurationCache cache=new VisitDurationCache();Provider provider=new Provider();
        for(Edge edge:scenario.initialCache)provider.stored.put(edge,seconds(edge));
        cache.use(7L,"bench","walk","synthetic",snapshot->{
            for(Edge edge:scenario.initialCache)snapshot.put(key(edge),seconds(edge),cache.now());return null;
        });
        VisitDurationMatrix collector=new VisitDurationMatrix(new RestTemplate(),provider,workers,cache);
        for(Step step:scenario.steps) {
            provider.clearCalls();
            List<Edge> expected=required(step);
            Set<Edge> before=new HashSet<>(provider.stored.keySet());
            List<Edge> missing=method==Method.NO_CACHE_SINGLE?expected:expected.stream().filter(e->!before.contains(e)).toList();
            if(method==Method.PANG3) {
                double[][] matrix=collector.collect(point(step.origin),step.visits.stream().map(WalkingBatchComparisonTest::point).toList(),
                    step.home==null?null:point(step.home),"walk","synthetic",7L,"bench",false);
                List<Integer> points=new ArrayList<>();points.add(step.origin);points.addAll(step.visits);if(step.home!=null)points.add(step.home);
                for(int a=0;a<=step.visits.size();a++)for(int b=1;b<points.size();b++)
                    assertEquals(points.get(a).equals(points.get(b))?0:seconds(new Edge(points.get(a),points.get(b))),matrix[a][b],0.0);
            } else {
                List<List<Integer>> paths=switch(method) {
                    case NO_CACHE_SINGLE,CACHE_SINGLE->singles(missing);
                    case CACHE_FIXED_ORDER_VIA->fixedOrder(missing);
                    case CACHE_FIRST_FIT_TRAIL->firstFit(missing);
                    case CACHE_EULER_REFERENCE->eulerReference(missing);
                    default->throw new AssertionError();
                };
                for(List<Integer> path:paths)provider.durations(path.stream().map(WalkingBatchComparisonTest::point).toList(),"synthetic");
            }
            for(Edge e:expected)assertEquals(seconds(e),provider.stored.get(e),"all directed costs must agree");
            Map<Edge,Integer> queried=new HashMap<>();
            List<List<Integer>> traces;
            synchronized(provider.calls){traces=new ArrayList<>(provider.calls);}
            for(List<Integer> path:traces)for(int i=1;i<path.size();i++)queried.merge(new Edge(path.get(i-1),path.get(i)),1,Integer::sum);
            int legs=queried.values().stream().mapToInt(Integer::intValue).sum();
            Set<Edge> desired=new HashSet<>(missing);
            int redundant=legs-(int)queried.keySet().stream().filter(desired::contains).count();
            int unnecessary=(int)queried.keySet().stream().filter(e->!expected.contains(e)).count();
            if(method==Method.PANG3 || method==Method.CACHE_FIRST_FIT_TRAIL || method==Method.CACHE_EULER_REFERENCE) {
                assertEquals(desired,queried.keySet(),"PANG3 must fetch all and only missing directed legs");
                assertEquals(missing.size(),legs,"PANG3 must not duplicate directed legs");
            }
            Map<String,Object> row=new LinkedHashMap<>();
            row.put("scenario",scenario.name);row.put("seed",scenario.seed);row.put("step",step.name);row.put("method",method.name());
            row.put("visits",step.visits.size());row.put("requiredLegs",expected.size());row.put("initiallyMissing",missing.size());
            row.put("requests",traces.size());row.put("queriedLegs",legs);row.put("redundantLegs",redundant);
            row.put("outsideRequiredLegs",unnecessary);row.put("capacityLowerBound",(missing.size()+5)/6);row.put("matrixMatches",true);
            if(scenario.name.startsWith("cold_") || scenario.name.equals("workflow")) {
                traces.sort(Comparator.comparing(Object::toString));row.put("requestPaths",traces);
            }
            rows.add(row);
        }
    }

    static List<Scenario> scenarios() {
        List<Scenario> all=new ArrayList<>();
        for(int n:new int[]{2,3,5,9,10,15,20})
            all.add(new Scenario("cold_"+n,0,List.of(new Step("cold",0,visits(n),null)),Set.of()));
        List<Step> workflow=new ArrayList<>();
        workflow.add(new Step("initial10",0,visits(10),null));
        workflow.add(new Step("unchanged10",0,visits(10),null));
        workflow.add(new Step("add11",0,visits(11),null));
        workflow.add(new Step("complete1",1,visits(11).subList(1,11),null));
        workflow.add(new Step("restore11",0,visits(11),null));
        workflow.add(new Step("moveOrigin",30,visits(11),null));
        workflow.add(new Step("addReturn",30,visits(11),40));
        workflow.add(new Step("replaceReturn",30,visits(11),41));
        all.add(new Scenario("workflow",0,workflow,Set.of()));
        List<Step> registration=new ArrayList<>();for(int n=2;n<=20;n++)registration.add(new Step("n"+n,0,visits(n),null));
        all.add(new Scenario("registration2to20",0,registration,Set.of()));
        for(int n:new int[]{5,10,20})for(int seed=0;seed<30;seed++) {
            List<Integer> order=visits(n);Collections.shuffle(order,new Random(seed));
            Step step=new Step("cold",0,order,null);
            all.add(new Scenario("permuted_"+n,seed,List.of(step),Set.of()));
            for(int percent:new int[]{25,50,75}) {
                List<Edge> edges=required(step);Collections.shuffle(edges,new Random(1000L+seed));
                Set<Edge> cached=new HashSet<>(edges.subList(0,edges.size()*percent/100));
                all.add(new Scenario("partial"+percent+"_"+n,seed,List.of(new Step("partial",0,order,null)),cached));
            }
        }
        return all;
    }

    @Test void compareProductionCollectorAgainstFiveExplicitBaselines() throws Exception {
        try {
            List<Scenario> inputs=scenarios();
            for(Scenario scenario:inputs)for(Method method:Method.values())run(scenario,method);
            Path root=Path.of(System.getProperty("user.dir")).getParent();
            Path output=root.resolve("output/patent-walking-benchmark-2026-11-04");Files.createDirectories(output);
            Map<String,Object> result=new LinkedHashMap<>();
            result.put("schema",1);result.put("scenarioCount",inputs.size());result.put("rowCount",rows.size());
            result.put("provider","synthetic, deterministic asymmetric context-independent costs; no network");
            result.put("limits","max 6 legs/request; request start != end; no consecutive identical points");
            Map<String,String> hashes=new LinkedHashMap<>();
            for(String file:List.of("backend/src/main/java/com/fieldwork/service/VisitDurationMatrix.java",
                "backend/src/main/java/com/fieldwork/service/VisitDurationCache.java",
                "backend/src/main/java/com/fieldwork/service/KakaoWalkingClient.java",
                "backend/src/test/java/com/fieldwork/service/WalkingBatchComparisonTest.java"))
                hashes.put(file,HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(root.resolve(file)))));
            result.put("sourceSha256",hashes);result.put("results",rows);
            new ObjectMapper().writerWithDefaultPrettyPrinter().writeValue(output.resolve("results.json").toFile(),result);
            StringBuilder csv=new StringBuilder("scenario,seed,step,method,visits,requiredLegs,initiallyMissing,requests,queriedLegs,redundantLegs,outsideRequiredLegs,capacityLowerBound,matrixMatches\n");
            for(Map<String,Object> row:rows) {
                List<String> values=new ArrayList<>();
                for(String field:csv.toString().substring(0,csv.indexOf("\n")).split(","))values.add(String.valueOf(row.get(field)));
                csv.append(String.join(",",values)).append('\n');
            }
            Files.writeString(output.resolve("results.csv"),csv,StandardCharsets.UTF_8);
            System.out.println("Walking comparison: "+inputs.size()+" scenarios, "+rows.size()+" rows; all matrices match. Output: "+output);
        } finally {workers.shutdownNow();}
    }
}
