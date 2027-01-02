import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.*;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.*;

/**
 * 체스 서버. 의존성 없이 JDK 17 이상에서 바로 실행한다: java Chess.java
 * 화면(web/)을 내려주고, Stockfish로 계산하고, 기록과 친선전을 맡는다.
 *
 * 환경 변수: PORT(8787) STOCKFISH(stockfish) THREADS(4) HASH_MB(256)
 */
public class Chess {
    static final int PORT = Integer.parseInt(env("PORT", "8787"));
    static final Path WEB = Path.of(env("WEB", "web")).toAbsolutePath().normalize();
    static final Path DATA = Path.of(env("DATA", "data")).toAbsolutePath().normalize();
    static final Map<String, String> TYPES = Map.of("woff2", "font/woff2", "html", "text/html; charset=utf-8", "js", "text/javascript; charset=utf-8", "wasm", "application/wasm", "json", "application/json", "png", "image/png", "webmanifest", "application/manifest+json", "txt", "text/plain; charset=utf-8");
    static final Pattern FEN = Pattern.compile("[1-8pnbrqkPNBRQK/]{15,80} [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \\d{1,3} \\d{1,4}");
    static final HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(3)).build();
    static final Engine engine = new Engine(env("STOCKFISH", "stockfish"));

    static String env(String k, String d) { String v = System.getenv(k); return v == null || v.isBlank() ? d : v; }

    public static void main(String[] a) throws Exception {
        if (a.length > 0 && a[0].equals("password")) { setPassword(); return; }
        if (a.length > 0 && a[0].equals("google")) { Google.setup(); return; }
        if (a.length > 0 && a[0].equals("lichess")) { Lichess.setup(); return; }
        // 느린 연결이 자리를 붙잡지 못하게 한다: 요청은 20초 안에 다 보내야 하고, 답은 4분 안에 끝나야 한다
        for (String[] k : new String[][]{{"sun.net.httpserver.maxReqTime", "20"}, {"sun.net.httpserver.maxRspTime", "240"}, {"jdk.httpserver.maxConnections", "300"}, {"sun.net.httpserver.nodelay", "true"}}) if (System.getProperty(k[0]) == null) System.setProperty(k[0], env(k[0].replaceAll(".*\\.", ""), k[1]));
        if (!Files.exists(DATA.resolve("password.txt")) || users().isEmpty()) { System.err.println("비밀번호가 없습니다. 먼저: server/install-mac.sh password"); System.exit(1); }
        loadTokens();
        // 이 맥 안에서만 열린다. 밖에서는 Tailscale Funnel을 거쳐 들어오고, API는 로그인해야 쓸 수 있다.
        HttpServer s = HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT), 0);
        s.setExecutor(new ThreadPoolExecutor(128, 128, 60, TimeUnit.SECONDS, new LinkedBlockingQueue<>(256)));
        s.createContext("/api/health", x -> handle(x, "GET", Chess::health));
        s.createContext("/api/login", x -> handle(x, "POST", Chess::login));
        s.createContext("/api/google/", x -> handle(x, "POST", Google::api));
        s.createContext("/api/nick", x -> handle(x, "POST", Google::nick));
        s.createContext("/api/leave", x -> handle(x, "POST", Google::leave));
        s.createContext("/api/logout", x -> handle(x, "POST", Chess::logout));
        s.createContext("/api/password", x -> handle(x, "POST", Chess::password));
        s.createContext("/api/me", x -> handle(x, "GET", Chess::me));
        s.createContext("/api/analyze", x -> handle(x, "POST", Chess::analyze));
        s.createContext("/api/state", x -> handle(x, x.getRequestMethod().equals("POST") ? "POST" : "GET", Chess::state));
        s.createContext("/api/archive", x -> handle(x, x.getRequestMethod().equals("POST") ? "POST" : "GET", Chess::archive));
        s.createContext("/api/push", x -> handle(x, x.getRequestMethod().equals("POST") ? "POST" : "GET", Push::api));
        s.createContext("/api/people", x -> handle(x, "GET", Chess::people));
        s.createContext("/api/lichess", x -> handle(x, "GET", Lichess::api));
        s.createContext("/api/invite/", x -> handle(x, "GET", Chess::invite));
        s.createContext("/api/duels", x -> handle(x, x.getRequestMethod().equals("POST") ? "POST" : "GET", Chess::duels));
        s.createContext("/", x -> handle(x, "GET", Chess::file));
        Runtime.getRuntime().addShutdownHook(new Thread(engine::close));
        s.start();
        System.out.println("체스: http://localhost:" + PORT);
        System.out.println("Stockfish: " + (engine.ready() ? "준비됨" : "실행하지 못했습니다. 'brew install stockfish'를 확인해 주세요."));
    }

    interface Work { void run(HttpExchange x) throws Exception; }

    static void handle(HttpExchange x, String method, Work w) throws IOException {
        String path = x.getRequestURI().getPath(), ip = ip(x); boolean in = false;
        try {
            if (cors(x)) return;
            // 한 곳에서 한꺼번에 열 수 있는 요청과 1분에 보낼 수 있는 요청을 제한한다. 이 맥 안에서 하는 요청은 세지 않는다
            if (!local(x)) { in = true; if (busy.merge(ip, 1, Integer::sum) > 12 || !Rate.ok("ip " + ip, 600)) { send(x, 429, Map.of("error", "요청이 너무 많아요. 잠시 뒤 다시 해 주세요.")); return; } }
            if (!x.getRequestMethod().equals(method)) { send(x, 405, Map.of("error", "method")); return; }
            // 다른 웹사이트가 몰래 호출하지 못하게 JSON 요청만 받는다
            String type = x.getRequestHeaders().getFirst("Content-Type");
            if (method.equals("POST") && (type == null || !type.startsWith("application/json"))) { send(x, 415, Map.of("error", "json only")); return; }
            if (path.startsWith("/api/") && !path.equals("/api/health") && !path.equals("/api/login") && !path.startsWith("/api/google/") && !path.startsWith("/api/invite/") && user(x) == null) { send(x, 401, Map.of("error", "login")); return; }
            w.run(x);
        } catch (IllegalArgumentException | ClassCastException | NullPointerException | IndexOutOfBoundsException | StackOverflowError e) {
            quiet(x, 400, "잘못된 요청입니다");
        } catch (Exception e) {
            System.err.println(x.getRequestURI() + " " + e);
            String m = String.valueOf(e.getMessage()); quiet(x, 502, m.matches(".*[가-힣].*") && !m.contains("/") ? m : "서버에서 문제가 생겼어요.");   // 파일 경로 같은 속사정은 내보내지 않는다
        } finally { if (in) busy.computeIfPresent(ip, (k, v) -> v > 1 ? v - 1 : null); x.close(); }
    }

    static final Map<String, Integer> busy = new ConcurrentHashMap<>();

    /** 접속한 곳. Tailscale이 적어 준 값이라 밖에서 꾸며 낼 수 없다 */
    static String ip(HttpExchange x) { String f = x.getRequestHeaders().getFirst("X-Forwarded-For"); return f == null ? "?" : f.substring(f.lastIndexOf(',') + 1).trim(); }

    /** 1분에 몇 번까지 */
    static class Rate {
        static final Map<String, long[]> m = new HashMap<>();
        static synchronized boolean ok(String k, int max) {
            long now = System.currentTimeMillis(); if (m.size() > 5000) m.values().removeIf(v -> now - v[0] > 60_000); if (m.size() > 20_000) m.clear();
            long[] v = m.computeIfAbsent(k, z -> new long[]{now, 0}); if (now - v[0] > 60_000) { v[0] = now; v[1] = 0; } return ++v[1] <= max;
        }
    }

    /* ---------- 로그인: 허용된 이름만 들어온다. 처음에는 같이 쓰는 비밀번호로 들어오고, 각자 비밀번호를 정하면 그 이름은 그것으로만 들어온다 ----------
       data/users.txt     허용된 이름, 한 줄에 하나. 첫 줄이 주인(로그인이 생기기 전 기록을 이어받는다)
       data/password.txt  처음 들어올 때 쓰는 비밀번호를 되돌릴 수 없게 바꾼 값
       data/pw/<이름>.txt  각자 정한 비밀번호. 잊으면 이 파일을 지우고 처음 비밀번호로 다시 들어온다
       data/google.txt    구글 로그인의 클라이언트 ID와 보안 비밀번호. 없으면 구글 로그인이 꺼진다
       data/google.json   구글로 들어온 사람 {id: {nick, t}}와, 이름에 연결한 구글 계정 {id: {name}}
       data/tokens.txt    로그인한 기기. 비밀번호를 바꾸면 모두 풀린다 */
    static final Set<String> ORIGINS = Set.of(env("ORIGIN", "https://nailseong.github.io").split(","));
    static final Map<String, String> tokens = new ConcurrentHashMap<>();   // sha256(토큰) → 이름

    static String norm(String s) { return java.text.Normalizer.normalize(s.trim(), java.text.Normalizer.Form.NFC); }

    static List<String> users() throws IOException {
        Path f = DATA.resolve("users.txt");
        if (!Files.exists(f)) return List.of();
        return Files.readAllLines(f).stream().map(Chess::norm).filter(x -> !x.isEmpty()).toList();
    }

    static Path own(String name) { return DATA.resolve("pw").resolve(java.net.URLEncoder.encode(name, StandardCharsets.UTF_8) + ".txt"); }

    static byte[] hash(String pw, byte[] salt) throws Exception {
        return javax.crypto.SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(new javax.crypto.spec.PBEKeySpec(norm(pw).toCharArray(), salt, 210_000, 256)).getEncoded();
    }

    static String hex(byte[] b) { return HexFormat.of().formatHex(b); }

    static String sha(String s) throws Exception { return hex(java.security.MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))); }

    static byte[] random(int n) { byte[] b = new byte[n]; new java.security.SecureRandom().nextBytes(b); return b; }

    static void secret(Path f, String text) throws IOException {
        Files.createDirectories(f.getParent());
        if (!Files.exists(f)) Files.createFile(f);
        f.toFile().setReadable(false, false); f.toFile().setReadable(true, true);
        Files.writeString(f, text);
    }

    static void setPassword() throws Exception {
        Console c = System.console();
        if (c == null) { System.err.println("터미널에서 직접 실행해 주세요."); System.exit(1); }
        if (users().isEmpty()) {
            Files.createDirectories(DATA);
            Files.write(DATA.resolve("users.txt"), Arrays.stream(c.readLine("들어올 수 있는 이름 (쉼표로 구분, 첫 사람이 주인): ").split(",")).map(Chess::norm).filter(x -> !x.isEmpty()).toList());
        }
        while (true) {
            String a = new String(c.readPassword("같이 쓸 비밀번호 (4자 이상, 화면에 보이지 않습니다): "));
            if (a.length() < 4) { System.out.println("4자 이상으로 정해 주세요."); continue; }
            if (!a.equals(new String(c.readPassword("한 번 더: ")))) { System.out.println("서로 다릅니다. 다시 입력해 주세요."); continue; }
            savePassword(a); System.out.println("저장했습니다. 들어올 수 있는 이름: " + String.join(", ", users())); return;
        }
    }

    static void savePassword(String pw) throws Exception {
        secret(DATA.resolve("password.txt"), seal(pw));
        secret(DATA.resolve("tokens.txt"), "");
    }

    static String seal(String pw) throws Exception { byte[] salt = random(16); return hex(salt) + ":" + hex(hash(pw, salt)); }

    /** 자기 비밀번호를 정한 이름은 그것만, 아니면 같이 쓰는 비밀번호로 확인한다 */
    static synchronized boolean check(String name, String pw) throws Exception {
        boolean mine = users().contains(name), has = mine && Files.exists(own(name));
        Path f = has ? own(name) : DATA.resolve("password.txt");
        String[] p = Files.readString(f).trim().split(":");
        boolean ok = java.security.MessageDigest.isEqual(hash(pw, HexFormat.of().parseHex(p[0])), HexFormat.of().parseHex(p[1]));
        return ok && (has || !mine || !Google.linked(name));   // 구글 계정을 연결했으면 같이 쓰는 비밀번호로는 못 들어온다
    }

    static synchronized void saveTokens() throws IOException {
        StringBuilder b = new StringBuilder(); tokens.forEach((k, v) -> b.append(k).append(' ').append(v).append('\n'));
        secret(DATA.resolve("tokens.txt"), b.toString());
    }

    static void loadTokens() throws IOException {
        for (String n : List.of("password.txt", "tokens.txt", "users.txt")) { File f = DATA.resolve(n).toFile(); if (f.exists()) { f.setReadable(false, false); f.setReadable(true, true); } }
        Path f = DATA.resolve("tokens.txt");
        if (Files.exists(f)) for (String l : Files.readAllLines(f)) { int i = l.indexOf(' '); if (i > 0) tokens.put(l.substring(0, i), l.substring(i + 1)); }
    }

    /* 비밀번호가 짧아도 버티게, 한 곳에서 5번 틀리면 그곳의 로그인을 닫고 틀릴 때마다 닫는 시간을 두 배로 늘린다(1분 → 최대 하루).
       여러 곳에서 나눠 찔러도 한 이름에 30번 틀리면 그 이름의 비밀번호 로그인을 한 시간 닫는다. 다른 사람과 이미 들어온 기기에는 영향이 없다 */
    static final Map<String, long[]> wrong = new HashMap<>();   // {틀린 횟수, 닫힌 때까지, 마지막으로 틀린 때}

    static synchronized long closed(String... keys) { long w = 0; for (String k : keys) { long[] v = wrong.get(k); if (v != null) w = Math.max(w, v[1] - System.currentTimeMillis()); } return w; }

    static synchronized void missed(String ip, String name) throws IOException {
        long now = System.currentTimeMillis(); if (wrong.size() > 5000) wrong.values().removeIf(v -> v[1] < now && now - v[2] > 3_600_000);
        long[] v = wrong.computeIfAbsent("ip " + ip, k -> new long[3]); v[2] = now; if (++v[0] >= 5) v[1] = now + Math.min(86_400_000L, 60_000L << Math.min(11, v[0] - 5));
        if (users().contains(name)) { long[] n = wrong.computeIfAbsent("name " + name, k -> new long[3]); if (now - n[2] > 86_400_000L) n[0] = 0; n[2] = now; if (++n[0] >= 30) { n[1] = now + 3_600_000L; n[0] = 0; } }
    }

    static synchronized void passed(String ip, String name) { wrong.remove("ip " + ip); wrong.remove("name " + name); }

    static boolean local(HttpExchange x) {
        var h = x.getRequestHeaders();
        return String.valueOf(h.getFirst("Host")).matches("(localhost|127\\.0\\.0\\.1)(:\\d+)?") && !h.containsKey("X-Forwarded-For") && !h.containsKey("X-Forwarded-Host") && !h.containsKey("X-Forwarded-Proto");
    }

    static String bearer(HttpExchange x) { String a = x.getRequestHeaders().getFirst("Authorization"); return a != null && a.startsWith("Bearer ") ? a.substring(7) : null; }

    static String user(HttpExchange x) throws Exception {
        String t = bearer(x), n = t == null ? null : tokens.get(sha(t));
        if (n == null || !(users().contains(n) || Google.has(n))) return null;
        seen.put(n, System.currentTimeMillis()); return n;
    }

    /** 주인이 등록한 이름인지. 구글로 들어온 사람은 기록만 맡기고, 맥의 계산과 설명은 쓰지 않는다 */
    static boolean member(String n) throws IOException { return users().contains(n); }

    /** 새로 로그인한 기기에 줄 것. 한 사람이 열 수 있는 기기는 20대까지 */
    static Map<String, Object> enter(String n) throws Exception {
        List<String> mine = tokens.entrySet().stream().filter(e -> e.getValue().equals(n)).map(Map.Entry::getKey).toList(); if (mine.size() >= 20) mine.subList(0, mine.size() - 19).forEach(tokens::remove);
        String t = hex(random(32)); tokens.put(sha(t), n); saveTokens();
        Map<String, Object> m = new LinkedHashMap<>(who(n)); m.put("token", t); return m;
    }

    static Map<String, Object> who(String n) throws Exception {
        boolean m = member(n); Map<String, Object> o = new LinkedHashMap<>();
        o.put("id", n); o.put("name", m ? n : Google.nickOf(n)); o.put("guest", !m); o.put("owner", m && users().get(0).equals(n)); o.put("own", !m || Files.exists(own(n)));
        o.put("duel", true); o.put("age", m || Google.aged(n)); o.put("google", Google.on()); o.put("linked", m && Google.linked(n)); return o;
    }

    /** 주인에게만: 누가 들어와 있고 어떤 방식으로 로그인하는지 */
    static void people(HttpExchange x) throws Exception {
        if (!users().get(0).equals(user(x))) { send(x, 403, Map.of("error", "주인만 볼 수 있어요.")); return; }
        List<Object> L = new ArrayList<>(); List<String> ids = new ArrayList<>(users()); synchronized (Google.class) { Google.all().forEach((k, v) -> { if (v.get("name") == null) ids.add(k); }); }
        for (String n : ids) {
            Path f = DATA.resolve("users").resolve(java.net.URLEncoder.encode(n, StandardCharsets.UTF_8) + ".json"); boolean m = member(n); long at = Math.max(seen.getOrDefault(n, 0L), Files.exists(f) ? Files.getLastModifiedTime(f).toMillis() : 0);
            Map<String, Object> r = new LinkedHashMap<>(Map.of("name", m ? n : Google.nickOf(n), "guest", !m, "devices", tokens.values().stream().filter(n::equals).count(), "at", at, "how", !m ? "google" : Google.linked(n) ? "linked" : Files.exists(own(n)) ? "own" : "shared")); r.put("push", Push.count(n)); long[] z = Push.last.get(n); if (z != null) { r.put("sent", z[0]); r.put("code", z[1]); } L.add(r);
        }
        send(x, 200, Map.of("people", L));
    }

    /** 한 번에 하나씩 확인한다. 동시에 여러 번 찔러서 잠금을 피하지 못하게 한다 */
    static final Object door = new Object();

    static void login(HttpExchange x) throws Exception {
        Map<?, ?> q = body(x);
        String name = norm((String) q.get("name")), pw = (String) q.get("password");
        synchronized (door) {
            long wait = local(x) ? 0 : closed("ip " + ip(x), "name " + name);
            if (wait > 0) { long m = (wait + 59_999) / 60_000; send(x, 429, Map.of("error", "여러 번 틀려서 닫았어요. " + (m < 60 ? m + "분" : (m + 59) / 60 + "시간") + " 뒤에 다시 해 주세요.")); return; }
            boolean ok = pw.length() <= 200 && check(name, pw), known = users().contains(name);   // 어느 쪽이 틀렸는지는 알려주지 않는다
            if (!ok || !known) { missed(ip(x), name); send(x, 401, Map.of("error", "이름이나 비밀번호가 맞지 않아요.")); return; }
            passed(ip(x), name);
        }
        send(x, 200, enter(name));
    }

    /** 내 비밀번호 정하기. 이미 정했으면 지금 비밀번호를 먼저 확인하고, 바꾸면 다른 기기는 모두 로그아웃된다 */
    static void password(HttpExchange x) throws Exception {
        Map<?, ?> q = body(x); String name = user(x), pw = (String) q.get("password"), old = q.get("old") instanceof String o ? o : "", mine = sha(bearer(x));
        if (!member(name)) throw new IllegalArgumentException("member");
        if (pw.length() < 6 || pw.length() > 100) { send(x, 400, Map.of("error", "비밀번호는 6자 이상으로 정해 주세요.")); return; }
        synchronized (door) {
            if (Files.exists(own(name))) {
                if (!local(x) && closed("ip " + ip(x), "name " + name) > 0) { send(x, 429, Map.of("error", "여러 번 틀려서 잠시 닫았어요. 나중에 다시 해 주세요.")); return; }
                if (old.length() > 200 || !check(name, old)) { missed(ip(x), name); send(x, 403, Map.of("error", "지금 비밀번호가 맞지 않아요.")); return; }
                passed(ip(x), name);
            }
            if (check0(pw)) { send(x, 400, Map.of("error", "처음 받은 비밀번호와 다르게 정해 주세요.")); return; }
            secret(own(name), seal(pw));
        }
        tokens.entrySet().removeIf(e -> e.getValue().equals(name) && !e.getKey().equals(mine)); saveTokens();
        send(x, 200, Map.of("ok", true));
    }

    static boolean check0(String pw) throws Exception { return check("", pw); }

    static void logout(HttpExchange x) throws Exception { tokens.remove(sha(bearer(x))); saveTokens(); send(x, 200, Map.of("ok", true)); }

    static void me(HttpExchange x) throws Exception {
        Map<String, Object> m = who(user(x)); boolean full = member(user(x));
        m.put("stockfish", full && engine.ready()); send(x, 200, m);
    }

    /** 게임 화면(GitHub Pages)에서 온 요청만 브라우저가 읽을 수 있게 한다 */
    static boolean cors(HttpExchange x) throws IOException {
        String o = x.getRequestHeaders().getFirst("Origin");
        if (o != null && ORIGINS.contains(o)) {
            var h = x.getResponseHeaders();
            h.set("Access-Control-Allow-Origin", o); h.set("Vary", "Origin"); h.set("Access-Control-Allow-Headers", "Authorization, Content-Type"); h.set("Access-Control-Allow-Methods", "GET, POST"); h.set("Access-Control-Max-Age", "86400");
        }
        if (!x.getRequestMethod().equals("OPTIONS")) return false;
        x.sendResponseHeaders(204, -1); return true;
    }

    static void quiet(HttpExchange x, int code, String msg) { try { if (x.getResponseCode() < 0) send(x, code, Map.of("error", msg)); } catch (IOException ignored) { } }

    static void send(HttpExchange x, int code, Object body) throws IOException {
        send(x, code, Json.write(body).getBytes(StandardCharsets.UTF_8));
    }

    /** 큰 답은 압축해서 보낸다. 기록과 보관함은 5분의 1쯤으로 준다 */
    static void send(HttpExchange x, int code, byte[] b) throws IOException {
        x.getResponseHeaders().set("Content-Type", TYPES.get("json"));
        String ok = x.getRequestHeaders().getFirst("Accept-Encoding");
        if (b.length > 1200 && ok != null && ok.contains("gzip")) {
            ByteArrayOutputStream o = new ByteArrayOutputStream(b.length / 3); try (var z = new java.util.zip.GZIPOutputStream(o)) { z.write(b); }
            b = o.toByteArray(); x.getResponseHeaders().set("Content-Encoding", "gzip"); x.getResponseHeaders().add("Vary", "Accept-Encoding");
        }
        x.sendResponseHeaders(code, b.length);
        x.getResponseBody().write(b);
    }

    static Map<?, ?> body(HttpExchange x) throws IOException {
        byte[] b = x.getRequestBody().readNBytes(64 * 1024 + 1);
        if (b.length > 64 * 1024) throw new IllegalArgumentException("too large");
        return (Map<?, ?>) Json.read(new String(b, StandardCharsets.UTF_8));
    }

    static int num(Object o, int d, int lo, int hi) { return o == null ? d : Math.max(lo, Math.min(hi, ((Number) o).intValue())); }

    /* ---------- API ---------- */
    static void health(HttpExchange x) throws Exception {
        send(x, 200, Map.of("app", "pocket-chess", "login", true, "google", Google.on()));
    }

    static boolean only(HttpExchange x) throws Exception { if (member(user(x))) return true; send(x, 403, Map.of("error", "이 기능은 등록된 사람만 쓸 수 있어요.")); return false; }

    static void analyze(HttpExchange x) throws Exception {
        if (!only(x)) return;
        Map<?, ?> q = body(x);
        String fen = (String) q.get("fen");
        if (!FEN.matcher(fen).matches() || fen.chars().filter(c -> c == 'K').count() < 1) throw new IllegalArgumentException("fen");
        send(x, 200, engine.analyze(fen, num(q.get("multipv"), 1, 1, 60), num(q.get("ms"), 300, 20, 5000), num(q.get("elo"), 0, 1320, 3190), num(q.get("depth"), 0, 1, 40)));
    }

    /** 기록 파일은 사람마다 따로 잠근다. 한 사람이 큰 보관함을 읽는 동안 다른 사람이 기다리지 않는다 */
    static final Map<String, Object> locks = new ConcurrentHashMap<>();
    static Object lockOf(String who) { return locks.computeIfAbsent(who, k -> new Object()); }

    /** 진도, 레이팅, 두던 판을 사람마다 파일 하나에 보관한다. 폰과 맥이 같은 기록을 쓴다 */
    static void state(HttpExchange x) throws Exception {
        if (!Rate.ok("state " + user(x), 90)) { send(x, 429, Map.of("error", "잠시 뒤 다시 해 주세요.")); return; }
        int BIG = member(user(x)) ? Chess.BIG : 1024 * 1024;   // 구글로 들어온 사람은 1MB까지
        Path file = DATA.resolve("users").resolve(java.net.URLEncoder.encode(user(x), StandardCharsets.UTF_8) + ".json");
        if (x.getRequestMethod().equals("POST")) {
            byte[] b = x.getRequestBody().readNBytes(BIG + 1);
            if (b.length > BIG || !(Json.read(new String(b, StandardCharsets.UTF_8)) instanceof Map<?, ?> m) || !(m.get("done") instanceof Map)) throw new IllegalArgumentException("state");
            synchronized (lockOf(user(x))) {
                Files.createDirectories(file.getParent());
                Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
                Files.write(tmp, b);
                if (Files.exists(file)) Files.copy(file, file.resolveSibling(file.getFileName() + ".bak"), StandardCopyOption.REPLACE_EXISTING);
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            }
            send(x, 200, Map.of("ok", true));
            return;
        }
        Path old = DATA.resolve("state.json");   // 로그인이 생기기 전 기록은 주인 것
        byte[] b;
        synchronized (lockOf(user(x))) {
            if (!Files.exists(file) && Files.exists(old) && users().get(0).equals(user(x))) { Files.createDirectories(file.getParent()); Files.copy(old, file); }
            b = Files.exists(file) ? Files.readAllBytes(file) : "{}".getBytes(StandardCharsets.UTF_8);
        }
        x.getResponseHeaders().set("Cache-Control", "no-store"); send(x, 200, b);
    }

    static void write(Path file, String text) throws IOException {   // 쓰다가 꺼져도 앞 내용이 남게, 옆에 쓰고 바꿔 끼운다
        Files.createDirectories(file.getParent());
        Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
        Files.writeString(tmp, text); Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
    }

    /* ---------- 지난 판 보관함: 사람마다 파일 하나. 한 판은 id로 구분하고, 총평이 붙은 판을 총평 없는 판이 덮지 않는다 ---------- */
    static final int BIG = 4 * 1024 * 1024;

    static void archive(HttpExchange x) throws Exception {
        if (!Rate.ok("archive " + user(x), 60)) { send(x, 429, Map.of("error", "잠시 뒤 다시 해 주세요.")); return; }
        boolean full = member(user(x)); int BIG = full ? Chess.BIG : 1024 * 1024;
        Path file = DATA.resolve("users").resolve(java.net.URLEncoder.encode(user(x), StandardCharsets.UTF_8) + ".games.json");
        boolean post = x.getRequestMethod().equals("POST"); byte[] in = post ? x.getRequestBody().readNBytes(BIG + 1) : null; if (post && in.length > BIG) throw new IllegalArgumentException("too large");
        Map<String, Object> out = archive(user(x), file, full, in, x.getRequestURI().getQuery()); x.getResponseHeaders().set("Cache-Control", "no-store"); send(x, 200, out);
    }

    static Map<String, Object> archive(String me, Path file, boolean full, byte[] in, String q) throws Exception { synchronized (lockOf(me)) {
        Map<String, Object> all = new LinkedHashMap<>(); long top = 0;
        if (Files.exists(file)) for (Object o : (List<?>) Json.read(Files.readString(file))) { Map<?, ?> g = (Map<?, ?>) o; all.put(String.valueOf(g.get("id")), g); top = Math.max(top, ((Number) g.get("z")).longValue()); }
        if (in != null) {
            long z = Math.max(top + 1, System.currentTimeMillis());
            for (Object o : (List<?>) ((Map<?, ?>) Json.read(new String(in, StandardCharsets.UTF_8))).get("games")) {
                Map<String, Object> g = new LinkedHashMap<>(); ((Map<?, ?>) o).forEach((k, v) -> g.put((String) k, v));
                String id = String.valueOf(g.get("id")); if (!(g.get("id") instanceof Number) || !(g.get("u") instanceof String)) throw new IllegalArgumentException("game");
                if (all.get(id) instanceof Map<?, ?> old && old.get("a") != null && g.get("a") == null) continue;
                g.put("z", z); all.put(id, g);
            }
            if (!full) while (all.size() > 300) all.remove(all.keySet().iterator().next());   // 구글로 들어온 사람은 최근 300판
            String out = Json.write(all.values()); if (out.length() > (full ? 64 : 6) * 1024 * 1024) throw new IllegalArgumentException("too large");
            write(file, out); return Map.of("z", z);
        }
        double from = q != null && q.matches("since=\\d{1,15}") ? Double.parseDouble(q.substring(6)) : 0;
        return Map.of("games", all.values().stream().filter(o -> ((Number) ((Map<?, ?>) o).get("z")).doubleValue() > from).toList());
    } }

    /* ---------- 친구랑 두기: 판의 상태와 시계는 서버가 갖는다. 규칙은 두 화면이 각자 확인하고, 서버는 차례와 순서를 지킨다 ----------
       st: open(링크를 보내고 기다림) ask(신청) on(두는 중) over(끝) no(거절). u: 둔 수. r: w b d. clk: 한 사람의 시간(ms), 0이면 제한 없음 */
    static final Map<String, Long> seen = new ConcurrentHashMap<>();
    static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");
    static Map<String, Map<String, Object>> duels;
    static final Object DUEL = new Object();                                  // 판을 읽고 바꿀 때 잡는 자물쇠
    static final Map<String, Long> news = new ConcurrentHashMap<>();         // 사람마다 판이 바뀐 횟수
    static final Map<String, Integer> waiting = new HashMap<>(); static int waits;
    static final long BOOT = System.currentTimeMillis(), HOLD = 10_000;

    record Reply(int code, byte[] body) { }
    static Reply reply(int code, Object body) { return new Reply(code, Json.write(body).getBytes(StandardCharsets.UTF_8)); }

    interface Test { boolean ok() throws Exception; }

    /** 바뀐 것이 생길 때까지 최대 10초 붙잡아 둔다. DUEL을 잡고 부르며, 기다리는 동안은 놓는다. 자리가 없으면 바로 답한다 */
    static void hold(String me, Test done) throws Exception {
        long end = System.currentTimeMillis() + HOLD, now;
        if (waits >= 90 || waiting.getOrDefault(me, 0) >= 4) return;
        waits++; waiting.merge(me, 1, Integer::sum);
        try { while (!done.ok() && (now = System.currentTimeMillis()) < end) { DUEL.wait(Math.min(1000, end - now)); } }
        finally { waits--; waiting.computeIfPresent(me, (k, v) -> v > 1 ? v - 1 : null); }
    }

    static Path duelFile() { return DATA.resolve("duels.json"); }

    @SuppressWarnings("unchecked")
    static void loadDuels() throws IOException {
        if (duels != null) return;
        duels = new LinkedHashMap<>();
        if (Files.exists(duelFile())) for (Object o : (List<?>) Json.read(Files.readString(duelFile()))) { Map<String, Object> d = (Map<String, Object>) o; duels.put((String) d.get("id"), d); }
    }

    static long lng(Map<?, ?> d, String k) { return d.get(k) instanceof Number n ? n.longValue() : 0; }

    static void saveDuel(Map<String, Object> d) throws IOException {
        d.put("v", lng(d, "v") + 1); d.put("t", System.currentTimeMillis());
        if (duels.size() > 1000) { Iterator<Map<String, Object>> i = duels.values().iterator(); while (duels.size() > 1000 && i.hasNext()) if (Set.of("over", "no").contains(i.next().get("st"))) i.remove(); }   // 끝난 판은 각자의 보관함에 남는다
        for (String k : List.of("w", "b")) if (d.get(k) instanceof String p) news.merge(p, 1L, Long::sum);
        write(duelFile(), Json.write(duels.values())); DUEL.notifyAll();   // 기다리고 있던 상대 화면에 바로 보낸다
    }

    static void finish(Map<String, Object> d, String r, String why) { d.put("st", "over"); d.put("r", r); d.put("why", why); d.remove("ask"); d.remove("askBy"); }

    static String turn(Map<String, Object> d) { return ((List<?>) d.get("u")).size() % 2 == 0 ? "w" : "b"; }

    /** 지금 차례인 사람의 남은 시간. 첫 수를 두기 전에는 줄지 않는다 */
    static long left(Map<String, Object> d) { String s = turn(d); return lng(d, s + "ms") - (((List<?>) d.get("u")).size() < 2 ? 0 : System.currentTimeMillis() - lng(d, "at")); }

    static boolean flag(Map<String, Object> d) {
        if (!"on".equals(d.get("st")) || lng(d, "clk") == 0 || left(d) > 0) return false;
        String s = turn(d); d.put(s + "ms", 0); finish(d, s.equals("w") ? "b" : "w", "time"); return true;
    }

    static boolean expire(Map<String, Object> d) throws IOException { if (!flag(d)) return false; saveDuel(d); return true; }

    /** 이 사람의 판이 바뀌면 달라지는 값 */
    static String key(String me) { return BOOT + "-" + news.getOrDefault(me, 0L); }

    /** 화면에 보일 이름. 계정 번호는 서로에게 보내지 않는다 */
    static String disp(Object id) { try { String n = id == null ? "" : member((String) id) ? (String) id : Google.nickOf((String) id); return n.isEmpty() ? id == null ? "" : "친구" : n; } catch (IOException e) { return "친구"; } }

    static Object other(Map<String, Object> d, String me) { return me.equals(d.get("w")) ? d.get("b") : d.get("w"); }

    static boolean here(Object id) { return id != null && System.currentTimeMillis() - seen.getOrDefault((String) id, 0L) < 15_000; }

    static Map<String, Object> view(Map<String, Object> d, String me) {
        Map<String, Object> m = new LinkedHashMap<>(d); m.put("now", System.currentTimeMillis()); m.put("seen", here(other(d, me)));
        m.put("my", me.equals(d.get("w")) ? "w" : "b"); m.put("mine", me.equals(d.get("by"))); m.put("askMine", me.equals(d.get("askBy")));
        for (String k : List.of("w", "b", "by", "askBy")) if (d.containsKey(k)) m.put(k, disp(d.get(k)));
        if (!"open".equals(d.get("st"))) m.remove("code"); return m;
    }

    static final long WEEK = 7 * 86_400_000L;

    static Map<String, Object> byCode(Object code) {
        long now = System.currentTimeMillis();
        if (code instanceof String c && c.length() == 16) for (Map<String, Object> d : duels.values()) if (c.equals(d.get("code"))) return "open".equals(d.get("st")) && now - lng(d, "t") > WEEK ? null : d;
        return null;
    }

    /** 초대 링크를 연 사람에게 누가 불렀는지만 알려 준다. 로그인하기 전에도 보인다 */
    static void invite(HttpExchange x) throws Exception { synchronized (DUEL) {
        loadDuels(); x.getResponseHeaders().set("Cache-Control", "no-store"); Map<String, Object> d = byCode(x.getRequestURI().getPath().substring("/api/invite/".length()));
        if (d == null || d.get("st").equals("no")) { send(x, 404, Map.of("error", "없거나 지난 초대예요.")); return; }
        send(x, 200, Map.of("name", disp(d.get("by")), "open", d.get("st").equals("open"), "side", d.get("by").equals(d.get("w")) ? "b" : "w"));
    } }

    static Map<String, Object> fresh(String me, String to, String side) {
        boolean white = side.equals("w") || !side.equals("b") && new java.security.SecureRandom().nextBoolean(); long id = System.currentTimeMillis(); while (duels.containsKey(Long.toString(id))) id++;
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("id", Long.toString(id)); d.put("w", white ? me : to); d.put("b", white ? to : me); d.put("by", me); d.put("st", to == null ? "open" : "ask"); d.put("u", new ArrayList<>());
        d.put("clk", 0); d.put("inc", 0); d.put("wms", 0); d.put("bms", 0); d.put("v", 0); if (to == null) d.put("code", hex(random(8)));
        duels.put((String) d.get("id"), d); return d;
    }

    /** 계정을 지운 사람의 판을 정리한다 */
    static void quitAll(String me) throws IOException { synchronized (DUEL) {
        loadDuels(); for (Map<String, Object> d : duels.values()) if (me.equals(d.get("w")) || me.equals(d.get("b"))) {
            if (d.get("st").equals("on")) { finish(d, me.equals(d.get("w")) ? "b" : "w", "resign"); saveDuel(d); } else if (Set.of("open", "ask").contains(d.get("st"))) { d.put("st", "no"); saveDuel(d); }
        }
    } }

    static void duels(HttpExchange x) throws Exception {
        String me = user(x), id = x.getRequestURI().getPath().replaceFirst("^/api/duels/?", "");
        boolean post = x.getRequestMethod().equals("POST"); Map<?, ?> q = post ? body(x) : null; Reply r;
        synchronized (DUEL) { r = duels(me, id, post, q); }   // 받고 보내는 동안은 다른 판을 막지 않는다
        x.getResponseHeaders().set("Cache-Control", "no-store"); send(x, r.code(), r.body());
    }

    static Reply duels(String me, String id, boolean post, Map<?, ?> q) throws Exception {
        loadDuels();
        if (id.equals("wait")) { String k = (String) q.get("k"); hold(me, () -> !key(me).equals(k)); id = ""; post = false; }   // 로비에서 기다린다
        if (id.isEmpty()) {
            long now = System.currentTimeMillis(); int live = 0;
            if (!post) {
                List<Object> mine = new ArrayList<>(); Map<String, Object> people = new LinkedHashMap<>();
                for (Map<String, Object> d : List.copyOf(duels.values())) if (me.equals(d.get("w")) || me.equals(d.get("b"))) {
                    if (flag(d)) saveDuel(d); String st = (String) d.get("st"), o = (String) other(d, me);
                    if (Set.of("ask", "on").contains(st) || st.equals("open") && now - lng(d, "t") < WEEK || st.equals("over") && now - lng(d, "t") < WEEK || st.equals("no") && now - lng(d, "t") < 60_000) mine.add(view(d, me));
                    if (Set.of("on", "over").contains(st) && o != null && (member(o) || Google.has(o))) { people.remove(o); people.put(o, Map.of("id", d.get("id"), "name", disp(o), "on", here(o))); }   // 같이 둔 적이 있는 사람
                }
                List<Object> p = new ArrayList<>(people.values()); Collections.reverse(p); return reply(200, Map.of("people", p.subList(0, Math.min(8, p.size())), "games", mine, "k", key(me)));
            }
            for (Map<String, Object> d : duels.values()) if (Set.of("open", "ask", "on").contains(d.get("st")) && me.equals(d.get("by")) && now - lng(d, "t") < WEEK) live++;
            if (live >= 20) { return reply(409, Map.of("error", "열어 둔 판이 너무 많아요. 먼저 정리해 주세요.")); }
            String side = String.valueOf(q.get("side")); Map<String, Object> was = q.get("again") instanceof String g ? duels.get(g) : null;
            if (was == null) { if (!Boolean.TRUE.equals(q.get("link"))) throw new IllegalArgumentException("link"); Map<String, Object> d = fresh(me, null, side); saveDuel(d); return reply(200, view(d, me)); }
            // 다시 신청은 같이 둔 적이 있는 사람에게만 된다
            if (!me.equals(was.get("w")) && !me.equals(was.get("b")) || !Set.of("on", "over").contains(was.get("st"))) throw new IllegalArgumentException("again");
            String to = (String) other(was, me); if (!member(to) && !Google.has(to)) { return reply(409, Map.of("error", "앱을 떠난 친구예요.")); }
            for (Map<String, Object> d : duels.values()) if (Set.of("ask", "on").contains(d.get("st")) && to.equals(other(d, me)) && (me.equals(d.get("w")) || me.equals(d.get("b")))) { return reply(409, Map.of("error", "이미 두고 있는 판이 있어요.", "id", d.get("id"))); }
            Map<String, Object> d = fresh(me, to, side); saveDuel(d); Push.tell(to, d, me, "한 판 두자고 해요."); return reply(200, view(d, me));
        }
        if (id.equals("join")) {
            Map<String, Object> d = byCode(q == null ? null : q.get("code")); if (d == null || d.get("st").equals("no")) { return reply(404, Map.of("error", "없거나 지난 초대예요.")); }
            if (me.equals(d.get("w")) || me.equals(d.get("b"))) { return reply(200, view(d, me)); }
            if (!d.get("st").equals("open")) { return reply(409, Map.of("error", "이미 다른 사람이 들어간 초대예요.")); }
            d.put(d.get("w") == null ? "w" : "b", me); d.put("st", "on"); d.put("at", System.currentTimeMillis()); saveDuel(d);
            String by = (String) d.get("by"); Push.tell(by, d, me, by.equals(d.get("w")) ? "초대를 받았어요. 내 차례예요." : "초대를 받았어요."); return reply(200, view(d, me));
        }
        Map<String, Object> d = duels.get(id);
        if (d == null || !me.equals(d.get("w")) && !me.equals(d.get("b"))) { return reply(404, Map.of("error", "없는 판이에요.")); }
        if (flag(d)) saveDuel(d);
        if (!post) { Push.looking(me, id); return reply(200, view(d, me)); }
        if ("wait".equals(q.get("act"))) {   // 화면이 아는 것과 달라질 때까지 기다렸다가 답한다
            long v = num(q.get("v"), -1, -1, Integer.MAX_VALUE); boolean s = Boolean.TRUE.equals(q.get("seen")); Object o = other(d, me); if (!Boolean.FALSE.equals(q.get("look"))) Push.looking(me, id);   // 창만 띄워 둔 컴퓨터는 보고 있는 것으로 치지 않는다
           
            hold(me, () -> lng(d, "v") != v || here(o) != s || expire(d));
            return reply(200, view(d, me));
        }
        String act = (String) q.get("act"), st = (String) d.get("st"), my = me.equals(d.get("w")) ? "w" : "b", foe = my.equals("w") ? "b" : "w";
        @SuppressWarnings("unchecked") List<Object> u = (List<Object>) d.get("u");
        boolean on = st.equals("on"), ok = true; String news = null, other = foe.equals("w") ? (String) d.get("w") : (String) d.get("b");
        switch (act) {
            case "yes" -> { if (ok = st.equals("ask") && !me.equals(d.get("by"))) { d.put("st", "on"); d.put("at", System.currentTimeMillis()); news = other.equals(d.get("w")) ? "신청을 받았어요. 내 차례예요." : "신청을 받았어요."; } }
            case "no" -> { if (ok = st.equals("ask") || st.equals("open")) d.put("st", "no"); }
            case "move" -> {
                String mv = (String) q.get("u");
                if (u.size() == num(q.get("n"), -1, -1, 9999) + 1 && mv.equals(u.get(u.size() - 1))) break;   // 답을 못 받아 다시 보낸 같은 수
                if (ok = on && turn(d).equals(my) && u.size() == num(q.get("n"), -1, -1, 9999) && UCI.matcher(mv).matches()) {
                    if (lng(d, "clk") > 0) d.put(my + "ms", left(d) + (u.size() < 2 ? 0 : lng(d, "inc")));
                    u.add(mv); d.put("at", System.currentTimeMillis()); d.remove("ask"); d.remove("askBy");
                    String end = String.valueOf(q.get("end"));
                    if (end.equals("mate")) finish(d, my, "mate"); else if (Set.of("stalemate", "material", "fifty", "rep").contains(end)) finish(d, "d", end);
                    String san = q.get("san") instanceof String z && z.matches("[A-Za-z0-9+#=-]{2,8}") ? z : mv;
                    news = san + (end.equals("mate") ? ". 체크메이트로 졌어요." : d.get("st").equals("over") ? ". 비겼어요." : ". 내 차례예요.");
                }
            }
            case "resign" -> { if (ok = on) { finish(d, foe, "resign"); news = "기권했어요. 이겼어요!"; } }
            case "ask" -> { String k = (String) q.get("k"); if (ok = on && Set.of("draw", "undo").contains(k) && (k.equals("draw") || !u.isEmpty())) { d.put("ask", k); d.put("askBy", me); news = k.equals("draw") ? "무승부, 어때요?" : "한 수 무르고 싶어 해요."; } }
            case "deny" -> { if (ok = on) { d.remove("ask"); d.remove("askBy"); } }
            case "allow" -> {
                if (ok = on && d.get("ask") != null && !me.equals(d.get("askBy"))) {
                    if (d.get("ask").equals("draw")) { finish(d, "d", "agree"); news = "무승부에 동의했어요."; }
                    else { news = "무르기를 받아줬어요."; int k = turn(d).equals(my) ? 1 : 2; while (k-- > 0 && !u.isEmpty()) u.remove(u.size() - 1); d.remove("ask"); d.remove("askBy"); d.put("at", System.currentTimeMillis()); }
                }
            }
            default -> ok = false;
        }
        if (ok) saveDuel(d);
        if (ok && news != null) Push.tell(other, d, me, news);
        return reply(ok ? 200 : 409, view(d, me));
    }

    static void file(HttpExchange x) throws Exception {
        String p = x.getRequestURI().getPath();
        Path f = WEB.resolve(p.equals("/") ? "index.html" : p.substring(1)).normalize();
        String name = f.getFileName().toString(), type = TYPES.get(name.substring(name.lastIndexOf('.') + 1));
        if (!f.startsWith(WEB) || type == null || !Files.isRegularFile(f)) { send(x, 404, Map.of("error", "not found")); return; }
        x.getResponseHeaders().set("Content-Type", type);
        x.getResponseHeaders().set("Cache-Control", "no-cache");
        x.sendResponseHeaders(200, Files.size(f));
        Files.copy(f, x.getResponseBody());
    }

    /* ---------- 주인의 Lichess 퍼즐 기록 ----------
       퍼즐 기록 읽기(puzzle:read)만 되는 키를 이 맥에만 둔다. 키는 화면으로 보내지 않고, 결과는 주인에게만 준다. 다른 사람에게는 이 주소가 없는 것처럼 답한다 */
    static class Lichess {
        static final String BASE = env("LICHESS", "https://lichess.org");
        static Map<String, Object> last; static long at, rest; static String used;

        static Path conf() { return DATA.resolve("lichess.txt"); }

        static HttpResponse<String> get(String key) throws Exception {
            return http.send(HttpRequest.newBuilder(URI.create(BASE + "/api/puzzle/dashboard/30")).timeout(Duration.ofSeconds(10)).header("Authorization", "Bearer " + key).header("Accept", "application/json").GET().build(), HttpResponse.BodyHandlers.ofString());
        }

        static void setup() throws Exception {
            Console c = System.console(); if (c == null) { System.err.println("터미널에서 직접 실행해 주세요."); System.exit(1); }
            System.out.println("키 만들기: https://lichess.org/account/oauth/token/create?scopes[]=puzzle:read&description=chess");
            String key = new String(c.readPassword("Lichess 키 (화면에 보이지 않습니다): ")).trim();
            if (!key.matches("[A-Za-z0-9_]{10,200}")) { System.err.println("키 모양이 아닙니다. 다시 복사해 주세요."); System.exit(1); }
            int code = get(key).statusCode(); if (code == 401 || code == 403) { System.err.println("Lichess가 받지 않는 키입니다. 퍼즐 기록 읽기(puzzle:read)를 켰는지 보세요."); System.exit(1); }
            secret(conf(), key + "\n"); System.out.println(code == 200 ? "연결했습니다. 앱의 퍼즐 화면을 다시 열어 보세요." : "저장했습니다. 지금은 Lichess가 답하지 않아(" + code + ") 나중에 확인합니다."); System.out.println("끄려면 이 파일을 지우세요: " + conf());
        }

        static void api(HttpExchange x) throws Exception {
            x.getResponseHeaders().set("Cache-Control", "no-store");
            if (!users().get(0).equals(user(x))) { send(x, 404, Map.of("error", "not found")); return; }
            send(x, 200, read());
        }

        /** 10분에 한 번만 묻는다. 답이 없으면 가진 것을 준다 */
        static synchronized Map<String, Object> read() throws Exception {
            if (!Files.exists(conf())) { last = null; used = null; return Map.of("on", false); }
            String key = Files.readString(conf()).trim(); long now = System.currentTimeMillis(); if (!key.equals(used)) { last = null; at = rest = 0; used = key; }
            if (last != null && now - at < 600_000) return last; if (now < rest) return last != null ? last : Map.of("on", true, "error", "wait");
            try {
                HttpResponse<String> r = get(key); int code = r.statusCode();
                if (code == 401 || code == 403) { last = null; rest = now + 60_000; return Map.of("on", true, "error", "key"); }
                if (code != 200) throw new IOException("lichess " + code);
                Map<?, ?> j = (Map<?, ?>) Json.read(r.body()); Map<String, Object> T = new LinkedHashMap<>();
                ((Map<?, ?>) j.get("themes")).forEach((k, v) -> T.put(String.valueOf(k), perf((Map<?, ?>) ((Map<?, ?>) v).get("results"))));
                at = now; return last = Map.of("on", true, "at", now, "all", perf((Map<?, ?>) j.get("global")), "themes", T);
            } catch (Exception e) { if (e instanceof InterruptedException) throw e; rest = now + 90_000; System.err.println("lichess: " + e.getClass().getSimpleName()); return last != null ? last : Map.of("on", true, "error", "wait"); }
        }

        static List<Object> perf(Map<?, ?> r) { return List.of(r.get("nb"), r.get("performance"), r.get("firstWins")); }   // 푼 수, 성적 레이팅, 처음에 맞힌 수
    }

    /* ---------- 구글 로그인(OpenID Connect, 인증 코드 방식 + PKCE) ----------
       화면은 구글이 돌려준 일회용 코드만 전하고, 서버가 보안 비밀번호와 함께 구글에 직접 물어 확인한다.
       받는 범위는 openid 하나라서 이름, 이메일, 사진은 오지 않는다. 계정 번호도 그대로 두지 않고 바꿔서 보관한다 */
    static class Google {
        static final String PAGE = env("PAGE", "https://nailseong.github.io/chess/"), AUTH = env("GOOGLE_AUTH", "https://accounts.google.com/o/oauth2/v2/auth"), TOKEN = env("GOOGLE_TOKEN", "https://oauth2.googleapis.com/token");
        static final int MOST = Integer.parseInt(env("GUESTS", "200"));   // 구글로 새로 받을 사람 수
        record Try(String verifier, String nonce, String link, long t) { }
        static final Map<String, Try> tries = new LinkedHashMap<>();
        static Map<String, Map<String, Object>> all;

        static Path conf() { return DATA.resolve("google.txt"); }
        static boolean on() { return Files.exists(conf()); }
        static String enc(String v) { return java.net.URLEncoder.encode(v, StandardCharsets.UTF_8); }
        static String b64(byte[] b) { return Base64.getUrlEncoder().withoutPadding().encodeToString(b); }

        static void setup() throws Exception {
            Console c = System.console(); if (c == null) { System.err.println("터미널에서 직접 실행해 주세요."); System.exit(1); }
            String id = c.readLine("클라이언트 ID: ").trim(), sec = new String(c.readPassword("클라이언트 보안 비밀번호 (화면에 보이지 않습니다): ")).trim();
            if (!id.endsWith(".apps.googleusercontent.com") || sec.length() < 10) { System.err.println("값이 맞지 않습니다. 구글 클라우드 콘솔에서 다시 복사해 주세요."); System.exit(1); }
            secret(conf(), id + "\n" + sec + "\n"); System.out.println("저장했습니다. 바로 구글 로그인이 켜집니다. 끄려면 이 파일을 지우세요: " + conf());
        }

        @SuppressWarnings("unchecked")
        static synchronized Map<String, Map<String, Object>> all() throws IOException {
            if (all != null) return all; Map<String, Map<String, Object>> m = new LinkedHashMap<>(); Path f = DATA.resolve("google.json");
            if (Files.exists(f)) ((Map<String, Object>) Json.read(Files.readString(f))).forEach((k, v) -> m.put(k, (Map<String, Object>) v)); return all = m;
        }

        static void save() throws IOException { Path f = DATA.resolve("google.json"); write(f, Json.write(all())); f.toFile().setReadable(false, false); f.toFile().setReadable(true, true); }
        static synchronized boolean has(String id) throws IOException { Map<String, Object> m = all().get(id); return m != null && m.get("name") == null; }
        static synchronized boolean linked(String name) throws IOException { return on() && all().values().stream().anyMatch(m -> name.equals(m.get("name"))); }
        static synchronized String nickOf(String id) throws IOException { Map<String, Object> m = all().get(id); return m == null || m.get("nick") == null ? "" : (String) m.get("nick"); }

        static void api(HttpExchange x) throws Exception {
            if (!on()) { send(x, 404, Map.of("error", "구글 로그인이 꺼져 있어요.")); return; }
            if (!local(x) && !Rate.ok("google " + ip(x), 20)) { send(x, 429, Map.of("error", "잠시 뒤 다시 해 주세요.")); return; }
            if (x.getRequestURI().getPath().equals("/api/google/start")) start(x); else if (x.getRequestURI().getPath().equals("/api/google/finish")) finish(x); else if (x.getRequestURI().getPath().equals("/api/google/join")) join(x); else throw new IllegalArgumentException("path");
        }

        static void start(HttpExchange x) throws Exception {
            Map<?, ?> q = body(x); String me = Boolean.TRUE.equals(q.get("link")) ? user(x) : null; if (Boolean.TRUE.equals(q.get("link")) && (me == null || !member(me))) throw new IllegalArgumentException("link");
            String state = b64(random(24)), nonce = b64(random(24)), ver = b64(random(48)); long now = System.currentTimeMillis();
            synchronized (tries) { tries.entrySet().removeIf(e -> now - e.getValue().t() > (e.getKey().startsWith("new ") ? 1_800_000 : 600_000)); while (tries.size() >= 1000) tries.remove(tries.keySet().iterator().next()); tries.put(state, new Try(ver, nonce, me, now)); }
            String id = Files.readAllLines(conf()).get(0).trim(), ch = b64(java.security.MessageDigest.getInstance("SHA-256").digest(ver.getBytes(StandardCharsets.US_ASCII)));
            send(x, 200, Map.of("state", state, "url", AUTH + "?response_type=code&scope=openid&prompt=select_account&client_id=" + enc(id) + "&redirect_uri=" + enc(PAGE) + "&state=" + state + "&nonce=" + nonce + "&code_challenge=" + ch + "&code_challenge_method=S256"));
        }

        /** 구글이 직접 준 ID 토큰을 확인한다. 보낸 곳, 받을 곳, 유효 시간, 일회용 값이 모두 맞아야 한다 */
        static String sub(String code, Try z) throws Exception {
            List<String> c = Files.readAllLines(conf()); String id = c.get(0).trim();
            String form = "grant_type=authorization_code&code=" + enc(code) + "&client_id=" + enc(id) + "&client_secret=" + enc(c.get(1).trim()) + "&redirect_uri=" + enc(PAGE) + "&code_verifier=" + enc(z.verifier());
            HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create(TOKEN)).timeout(Duration.ofSeconds(10)).header("Content-Type", "application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(form)).build(), HttpResponse.BodyHandlers.ofString());
            if (r.statusCode() != 200) { System.err.println("구글 " + r.statusCode() + " " + r.body().replaceAll("\\s+", " ")); return null; }
            String[] p = ((String) ((Map<?, ?>) Json.read(r.body())).get("id_token")).split("\\.");
            Map<?, ?> t = (Map<?, ?>) Json.read(new String(Base64.getUrlDecoder().decode(p[1]), StandardCharsets.UTF_8));
            boolean ok = Set.of("https://accounts.google.com", "accounts.google.com").contains(t.get("iss")) && id.equals(t.get("aud")) && z.nonce().equals(t.get("nonce")) && ((Number) t.get("exp")).longValue() > System.currentTimeMillis() / 1000 && t.get("sub") instanceof String s && !s.isEmpty();
            return ok ? (String) t.get("sub") : null;
        }

        static void finish(HttpExchange x) throws Exception {
            Map<?, ?> q = body(x); Try z; synchronized (tries) { z = tries.remove((String) q.get("state")); }
            String code = (String) q.get("code"); if (z == null || System.currentTimeMillis() - z.t() > 600_000) { send(x, 400, Map.of("error", "시간이 지났어요. 다시 눌러 주세요.")); return; }
            if (z.link() != null && !z.link().equals(user(x))) throw new IllegalArgumentException("link");
            String sub = code.length() > 2000 ? null : sub(code, z); if (sub == null) { send(x, 401, Map.of("error", "구글 로그인을 확인하지 못했어요. 다시 해 주세요.")); return; }
            String id = "g-" + sha("chess " + sub).substring(0, 32); String name;
            synchronized (Google.class) {
                Map<String, Object> m = all().get(id);
                if (z.link() != null) {
                    if (m != null && !z.link().equals(m.get("name"))) { send(x, 409, Map.of("error", m.get("name") == null ? "이 구글 계정으로 이미 따로 시작했어요. 그 계정을 지운 뒤 연결해 주세요." : "이 구글 계정은 다른 이름에 연결돼 있어요.")); return; }
                    all().values().removeIf(v -> z.link().equals(v.get("name"))); all().put(id, new LinkedHashMap<>(Map.of("name", z.link()))); save(); send(x, 200, who(z.link())); return;
                }
                if (m == null) {
                    if (full()) { send(x, 403, Map.of("error", "지금은 새로 시작할 수 없어요. 자리가 다 찼어요.")); return; }
                    // 나이를 확인하고 별명을 정하기 전에는 아무것도 저장하지 않는다. 구글을 다시 거치지 않게 표만 잠깐 들고 있는다
                    String t = b64(random(24)); synchronized (tries) { tries.put("new " + t, new Try("", "", id, System.currentTimeMillis())); } send(x, 200, Map.of("signup", t)); return;
                }
                name = m.get("name") instanceof String n ? n : id;
            }
            if (!name.equals(id) && !member(name)) { send(x, 403, Map.of("error", "지금은 들어올 수 없는 이름이에요.")); return; }
            send(x, 200, Chess.enter(name));
        }

        static boolean full() throws IOException { return all().values().stream().filter(v -> v.get("name") == null).count() >= MOST; }

        static void join(HttpExchange x) throws Exception {
            Map<?, ?> q = body(x); String n = nickOk(x, q); if (n == null) return; Try z; synchronized (tries) { z = tries.remove("new " + q.get("ticket")); }
            if (z == null || System.currentTimeMillis() - z.t() > 1_800_000) { send(x, 400, Map.of("error", "시간이 지났어요. 구글로 다시 시작해 주세요.", "late", true)); return; }
            synchronized (Google.class) {
                if (!all().containsKey(z.link()) && full()) { send(x, 403, Map.of("error", "지금은 새로 시작할 수 없어요. 자리가 다 찼어요.")); return; }
                Map<String, Object> m = all().get(z.link()); if (m != null && m.get("name") != null) throw new IllegalArgumentException("linked");
                all().put(z.link(), new LinkedHashMap<>(Map.of("t", System.currentTimeMillis(), "nick", n, "age", true))); save();
            }
            send(x, 200, Chess.enter(z.link()));
        }

        /** 별명과 나이 확인. 맞지 않으면 답을 보내고 null */
        static String nickOk(HttpExchange x, Map<?, ?> q) throws Exception {
            String n = norm((String) q.get("nick")).replaceAll(" +", " ");
            if (!NICK.matcher(n).matches()) { send(x, 400, Map.of("error", "별명은 한글, 영어, 숫자로 12자까지예요.")); return null; }
            if (users().contains(n)) { send(x, 400, Map.of("error", "쓸 수 없는 별명이에요. 다른 별명으로 해 주세요.")); return null; }
            if (!Boolean.TRUE.equals(q.get("age"))) { send(x, 400, Map.of("error", "만 14세 이상인지 확인해 주세요.")); return null; }
            return n;
        }

        static synchronized boolean aged(String id) throws IOException { Map<String, Object> m = all().get(id); return m != null && Boolean.TRUE.equals(m.get("age")); }

        static final Pattern NICK = Pattern.compile("[\\p{L}\\p{N}][\\p{L}\\p{N} ._-]{0,11}");

        static void nick(HttpExchange x) throws Exception {
            String me = user(x); if (member(me)) throw new IllegalArgumentException("member"); String n = nickOk(x, body(x)); if (n == null) return;
            synchronized (Google.class) { all().get(me).put("nick", n); all().get(me).put("age", true); save(); } send(x, 200, who(me));
        }

        /** 구글로 들어온 사람이 자기 계정과 기록을 모두 지운다 */
        static void leave(HttpExchange x) throws Exception {
            String me = user(x); if (member(me)) throw new IllegalArgumentException("member");
            quitAll(me); Push.forget(me);
            synchronized (lockOf(me)) { for (String e : List.of(".json", ".json.bak", ".json.tmp", ".games.json", ".games.json.tmp")) Files.deleteIfExists(DATA.resolve("users").resolve(me + e)); }
            synchronized (Google.class) { all().remove(me); save(); } tokens.values().removeIf(me::equals); saveTokens(); send(x, 200, Map.of("ok", true));
        }
    }

    /* ---------- 푸시 알림(Web Push). 브라우저 회사의 서버로 암호화해서 보내면 그쪽이 기기에 띄운다. RFC 8030, 8188, 8291, 8292 ----------
       data/push-key.txt  이 서버의 서명 키. 처음 켤 때 만든다
       data/push.json     알림을 켠 기기 [{user, endpoint, p256dh, auth}] */
    static class Push {
        static final Pattern HOSTS = Pattern.compile(env("PUSH_HOSTS", "https://([a-z0-9-]+\\.)*(push\\.apple\\.com|fcm\\.googleapis\\.com|push\\.services\\.mozilla\\.com|notify\\.windows\\.com)/.+"));
        static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
        static final ScheduledExecutorService later = Executors.newSingleThreadScheduledExecutor(r -> { Thread t = new Thread(r); t.setDaemon(true); return t; });
        static final Map<String, Long> eyes = new ConcurrentHashMap<>();   // 사람+판 → 마지막으로 그 판을 본 때
        static List<Map<String, Object>> subs; static java.security.interfaces.ECPrivateKey key; static byte[] pub;

        static byte[] un64(String s) { return Base64.getUrlDecoder().decode(s.replace("=", "").replace('+', '-').replace('/', '_')); }

        static byte[] fixed(java.math.BigInteger n) { byte[] a = n.toByteArray(), b = new byte[32]; int k = Math.min(32, a.length); System.arraycopy(a, a.length - k, b, 32 - k, k); return b; }

        static byte[] cat(byte[]... p) { ByteArrayOutputStream o = new ByteArrayOutputStream(); for (byte[] b : p) o.writeBytes(b); return o.toByteArray(); }

        static byte[] point(java.security.interfaces.ECPublicKey k) { return cat(new byte[]{4}, fixed(k.getW().getAffineX()), fixed(k.getW().getAffineY())); }

        static java.security.KeyPair pair() throws Exception { var g = java.security.KeyPairGenerator.getInstance("EC"); g.initialize(new java.security.spec.ECGenParameterSpec("secp256r1")); return g.generateKeyPair(); }

        @SuppressWarnings("unchecked")
        static synchronized void load() throws Exception {
            if (key != null) return;
            Path f = DATA.resolve("push-key.txt");
            if (!Files.exists(f)) { var k = pair(); secret(f, B64.encodeToString(k.getPrivate().getEncoded()) + "\n" + B64.encodeToString(point((java.security.interfaces.ECPublicKey) k.getPublic()))); }
            List<String> l = Files.readAllLines(f); Path g = DATA.resolve("push.json");
            subs = new ArrayList<>(); if (Files.exists(g)) for (Object o : (List<?>) Json.read(Files.readString(g))) subs.add((Map<String, Object>) o);
            pub = un64(l.get(1)); key = (java.security.interfaces.ECPrivateKey) java.security.KeyFactory.getInstance("EC").generatePrivate(new java.security.spec.PKCS8EncodedKeySpec(un64(l.get(0))));
        }

        static synchronized void save() throws IOException { secret(DATA.resolve("push.json"), Json.write(subs)); }

        static void api(HttpExchange x) throws Exception {
            load(); String me = user(x);
            if (x.getRequestMethod().equals("GET")) { send(x, 200, Map.of("key", B64.encodeToString(pub))); return; }
            Map<?, ?> q = body(x); String act = (String) q.get("act"), end = (String) q.get("endpoint");
            if (act.equals("on")) {
                String p = (String) q.get("p256dh"), a = (String) q.get("auth");
                if (end.length() > 1000 || !HOSTS.matcher(end).matches() || un64(p).length != 65 || un64(a).length != 16) throw new IllegalArgumentException("subscription");
                synchronized (Push.class) { subs.removeIf(s -> end.equals(s.get("endpoint"))); while (subs.stream().filter(s -> me.equals(s.get("user"))).count() >= 8) subs.remove(subs.stream().filter(s -> me.equals(s.get("user"))).findFirst().get()); subs.add(new LinkedHashMap<>(Map.of("user", me, "endpoint", end, "p256dh", p, "auth", a))); save(); }
                send(x, 200, Map.of("ok", true)); return;
            }
            if (act.equals("off")) { synchronized (Push.class) { subs.removeIf(s -> end.equals(s.get("endpoint")) && me.equals(s.get("user"))); save(); } send(x, 200, Map.of("ok", true)); return; }
            if (!act.equals("test")) throw new IllegalArgumentException("act");
            Map<String, Object> s; synchronized (Push.class) { s = subs.stream().filter(z -> end.equals(z.get("endpoint")) && me.equals(z.get("user"))).findFirst().orElse(null); }
            int code = s == null ? 0 : post(s, Json.write(Map.of("title", "체스", "body", "알림이 잘 와요. 이제 내 차례를 알려드릴게요.", "tag", "test", "url", "#duel")), "test");
            send(x, 200, Map.of("code", code));
        }

        static void forget(String me) throws Exception { load(); synchronized (Push.class) { if (subs.removeIf(s -> me.equals(s.get("user")))) save(); } }

        /** 사람마다 마지막으로 알리려 한 때와 결과: 201 보냄, 0 켠 기기 없음, 1 판을 보고 있어서 안 보냄, -1 연결 실패, 나머지는 거절 */
        static final Map<String, long[]> last = new ConcurrentHashMap<>();
        static void note(String who, long code) { last.put(who, new long[]{System.currentTimeMillis(), code}); }
        static long count(String who) throws Exception { load(); synchronized (Push.class) { return subs.stream().filter(s -> who.equals(s.get("user"))).count(); } }

        static void looking(String who, String id) { eyes.put(who + "/" + id, System.currentTimeMillis()); }

        /** 그 판을 지금 보고 있는 사람에게는 보내지 않는다 */
        static void tell(String to, Map<String, Object> d, String who, String text) {
            if (to == null) return; String from = disp(who);
            String id = (String) d.get("id"); long at = System.currentTimeMillis(); boolean near = at - eyes.getOrDefault(to + "/" + id, 0L) < HOLD + 3000;
            later.schedule(() -> {   // 화면을 막 끈 사람일 수도 있어서, 보고 있었다면 새 판을 받아 갔는지 보고 정한다
                if (eyes.getOrDefault(to + "/" + id, 0L) > at) { note(to, 1); return; }
                try {
                    load(); List<Map<String, Object>> l; synchronized (Push.class) { l = subs.stream().filter(s -> to.equals(s.get("user"))).toList(); }
                    int best = 0; for (Map<String, Object> s : l) { int c = post(s, Json.write(Map.of("title", from, "body", text, "tag", "duel-" + id, "url", "#duel-" + id)), "duel" + id); if (best < 200 || best >= 300) best = c; }
                    note(to, best);
                } catch (Exception e) { System.err.println("푸시 " + e); }
            }, near ? 3000 : 0, TimeUnit.MILLISECONDS);
        }

        /** 애플은 Topic을 base64url로 풀어 본다. 글자 수가 4로 나눠 1이 남으면 400(BadWebPushTopic)이라서, 늘 32자가 되게 바꾼다 */
        static String topic(String t) throws Exception { return B64.encodeToString(Arrays.copyOf(java.security.MessageDigest.getInstance("SHA-256").digest(t.getBytes(StandardCharsets.UTF_8)), 24)); }

        static int post(Map<String, Object> s, String json, String topic) {
            try {
                String end = (String) s.get("endpoint"); URI u = URI.create(end);
                HttpResponse<String> r = http.send(HttpRequest.newBuilder(u).timeout(Duration.ofSeconds(15)).header("TTL", "86400").header("Urgency", "high").header("Topic", topic(topic)).header("Content-Encoding", "aes128gcm").header("Content-Type", "application/octet-stream")
                        .header("Authorization", "vapid t=" + jwt(u.getScheme() + "://" + u.getAuthority()) + ", k=" + B64.encodeToString(pub))
                        .POST(HttpRequest.BodyPublishers.ofByteArray(seal(json.getBytes(StandardCharsets.UTF_8), un64((String) s.get("p256dh")), un64((String) s.get("auth")), pair(), random(16)))).build(), HttpResponse.BodyHandlers.ofString());
                if (r.statusCode() == 404 || r.statusCode() == 410) synchronized (Push.class) { subs.remove(s); save(); }   // 앱을 지웠거나 알림을 껐다
                if (r.statusCode() >= 300) System.err.println("푸시 " + u.getHost() + " " + r.statusCode() + " " + r.body());
                return r.statusCode();
            } catch (Exception e) { System.err.println("푸시 " + e); return -1; }
        }

        static String jwt(String aud) throws Exception {
            String t = B64.encodeToString("{\"typ\":\"JWT\",\"alg\":\"ES256\"}".getBytes()) + "." + B64.encodeToString(Json.write(new TreeMap<>(Map.of("aud", aud, "exp", System.currentTimeMillis() / 1000 + 43_200, "sub", "https://nailseong.github.io/chess/"))).getBytes(StandardCharsets.UTF_8));
            var g = java.security.Signature.getInstance("SHA256withECDSAinP1363Format"); g.initSign(key); g.update(t.getBytes()); return t + "." + B64.encodeToString(g.sign());
        }

        static byte[] mac(byte[] k, byte[]... d) throws Exception { var m = javax.crypto.Mac.getInstance("HmacSHA256"); m.init(new javax.crypto.spec.SecretKeySpec(k, "HmacSHA256")); return m.doFinal(cat(d)); }

        /** 받는 기기만 풀 수 있게 잠근다 */
        static byte[] seal(byte[] text, byte[] ua, byte[] auth, java.security.KeyPair as, byte[] salt) throws Exception {
            var my = (java.security.interfaces.ECPublicKey) as.getPublic(); byte[] asPub = point(my), one = {1};
            var w = new java.security.spec.ECPoint(new java.math.BigInteger(1, Arrays.copyOfRange(ua, 1, 33)), new java.math.BigInteger(1, Arrays.copyOfRange(ua, 33, 65)));
            var ka = javax.crypto.KeyAgreement.getInstance("ECDH"); ka.init(as.getPrivate()); ka.doPhase(java.security.KeyFactory.getInstance("EC").generatePublic(new java.security.spec.ECPublicKeySpec(w, my.getParams())), true);
            byte[] ikm = mac(mac(auth, ka.generateSecret()), "WebPush: info\0".getBytes(), ua, asPub, one), prk = mac(salt, ikm);
            byte[] cek = Arrays.copyOf(mac(prk, "Content-Encoding: aes128gcm\0".getBytes(), one), 16), nonce = Arrays.copyOf(mac(prk, "Content-Encoding: nonce\0".getBytes(), one), 12);
            var c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding"); c.init(javax.crypto.Cipher.ENCRYPT_MODE, new javax.crypto.spec.SecretKeySpec(cek, "AES"), new javax.crypto.spec.GCMParameterSpec(128, nonce));
            return cat(salt, new byte[]{0, 0, 16, 0, 65}, asPub, c.doFinal(cat(text, new byte[]{2})));
        }
    }

    /* ---------- Stockfish 프로세스 하나를 차례로 쓴다. 죽거나 멈추면 다시 띄운다 ---------- */
    static class Engine {
        static final Pattern INFO = Pattern.compile(" multipv (\\d+) score (cp|mate) (-?\\d+)(?! (?:lower|upper)bound).*? pv (.+)");
        final List<String> cmd; Process p; BufferedWriter in; BlockingQueue<String> out;
        Engine(String c) { cmd = List.of(c.split(" ")); }

        synchronized boolean ready() { try { start(); return true; } catch (Exception e) { return false; } }

        private void start() throws Exception {
            if (p != null && p.isAlive()) return;
            ProcessBuilder b = new ProcessBuilder(cmd).redirectErrorStream(true);
            b.environment().merge("PATH", "/opt/homebrew/bin:/usr/local/bin", (o, n) -> o + ":" + n);
            if (!cmd.get(0).contains("/")) for (String d : List.of("/opt/homebrew/bin/", "/usr/local/bin/")) if (Files.isExecutable(Path.of(d + cmd.get(0)))) { List<String> c = new ArrayList<>(cmd); c.set(0, d + cmd.get(0)); b.command(c); break; }
            Process np = b.start(); BlockingQueue<String> q = new LinkedBlockingQueue<>();
            p = np; out = q; in = new BufferedWriter(new OutputStreamWriter(np.getOutputStream(), StandardCharsets.UTF_8));
            Thread t = new Thread(() -> { try (BufferedReader r = np.inputReader()) { for (String l; (l = r.readLine()) != null; ) q.add(l); } catch (IOException ignored) { } });
            t.setDaemon(true); t.start();
            try {
                put("uci"); until("uciok", 15000);
                put("setoption name Threads value " + env("THREADS", "4")); put("setoption name Hash value " + env("HASH_MB", "256"));
                put("isready"); until("readyok", 15000);
            } catch (Exception e) { close(); throw e; }
        }

        private void put(String s) throws IOException { in.write(s); in.newLine(); in.flush(); }

        private List<String> until(String word, long ms) throws Exception {
            List<String> got = new ArrayList<>(); long end = System.nanoTime() + ms * 1_000_000;
            while (true) {
                String l = out.poll(Math.max(1, (end - System.nanoTime()) / 1_000_000), TimeUnit.MILLISECONDS);
                if (l == null) { if (System.nanoTime() >= end || !p.isAlive()) throw new IOException("Stockfish가 답하지 않습니다"); continue; }
                got.add(l);
                if (l.startsWith(word)) return got;
            }
        }

        /** elo가 0이면 온 힘으로, depth가 0이면 시간만 제한해서 계산한다 */
        synchronized Map<String, Object> analyze(String fen, int n, int ms, int elo, int depth) throws Exception {
            start();
            List<String> log;
            try { out.clear(); put("setoption name MultiPV value " + n); put("setoption name UCI_LimitStrength value " + (elo > 0)); if (elo > 0) put("setoption name UCI_Elo value " + elo);
                put("position fen " + fen); put("go movetime " + ms + (depth > 0 ? " depth " + depth : "")); log = until("bestmove", ms + 5000L); }
            catch (Exception e) { close(); throw e; }
            Map<Integer, Object> best = new TreeMap<>();
            for (String l : log) {
                Matcher m = INFO.matcher(l); if (!m.find()) continue;
                int v = Integer.parseInt(m.group(3)), cp = m.group(2).equals("cp") ? v : v > 0 ? 10000 - v : -10000 - v;   // 체크메이트는 ±(10000 - 남은 수)
                best.put(Integer.parseInt(m.group(1)), Map.of("cp", cp, "pv", List.of(m.group(4).trim().split(" "))));
            }
            return Map.of("lines", new ArrayList<>(best.values()), "best", log.get(log.size() - 1).split(" ")[1]);
        }

        synchronized void close() { if (p != null) p.destroyForcibly(); p = null; }
    }

    /* ---------- 작은 JSON 읽기/쓰기 ---------- */
    static class Json {
        final String s; int i;
        Json(String s) { this.s = s; }

        static Object read(String s) { Json j = new Json(s); Object v = j.value(0); j.ws(); if (j.i != s.length()) throw new IllegalArgumentException("json"); return v; }

        void ws() { while (i < s.length() && s.charAt(i) <= ' ') i++; }
        char next() { if (i >= s.length()) throw new IllegalArgumentException("json"); return s.charAt(i++); }
        boolean eat(char c) { ws(); if (i < s.length() && s.charAt(i) == c) { i++; return true; } return false; }
        void need(char c) { if (!eat(c)) throw new IllegalArgumentException("json " + i); }

        Object value(int d) {
            if (d > 1500) throw new IllegalArgumentException("deep");
            if (eat('{')) { Map<String, Object> m = new LinkedHashMap<>(); if (eat('}')) return m; do { need('"'); String k = str(); need(':'); m.put(k, value(d + 1)); } while (eat(',')); need('}'); return m; }
            if (eat('[')) { List<Object> l = new ArrayList<>(); if (eat(']')) return l; do l.add(value(d + 1)); while (eat(',')); need(']'); return l; }
            if (eat('"')) return str();
            int a = i; while (i < s.length() && ",]} \n\r\t".indexOf(s.charAt(i)) < 0) i++;
            String w = s.substring(a, i);
            return switch (w) { case "true" -> true; case "false" -> false; case "null" -> null; default -> Double.valueOf(w); };
        }

        String str() {
            StringBuilder b = new StringBuilder();
            for (char c; (c = next()) != '"'; ) {
                if (c != '\\') { b.append(c); continue; }
                c = next();
                switch (c) { case 'n' -> b.append('\n'); case 't' -> b.append('\t'); case 'r' -> b.append('\r'); case 'b' -> b.append('\b'); case 'f' -> b.append('\f');
                    case 'u' -> { if (i + 4 > s.length()) throw new IllegalArgumentException("json"); b.append((char) Integer.parseInt(s.substring(i, i += 4), 16)); }
                    default -> b.append(c); }
            }
            return b.toString();
        }

        static String write(Object o) {
            if (o instanceof Map<?, ?> m) { StringJoiner j = new StringJoiner(",", "{", "}"); m.forEach((k, v) -> j.add(write(k.toString()) + ":" + write(v))); return j.toString(); }
            if (o instanceof Collection<?> c) { StringJoiner j = new StringJoiner(",", "[", "]"); c.forEach(v -> j.add(write(v))); return j.toString(); }
            if (o == null || o instanceof Number || o instanceof Boolean) return String.valueOf(o);
            StringBuilder b = new StringBuilder("\"");
            for (char c : o.toString().toCharArray()) { if (c == '"' || c == '\\') b.append('\\').append(c); else if (c < 32) b.append(String.format("\\u%04x", (int) c)); else b.append(c); }
            return b.append('"').toString();
        }
    }
}
