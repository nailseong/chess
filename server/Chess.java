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
 * 화면(web/)을 내려주고, Stockfish로 계산하고, Ollama에 설명을 맡긴다.
 *
 * 환경 변수: PORT(8787) STOCKFISH(stockfish) THREADS(4) HASH_MB(256) OLLAMA(http://127.0.0.1:11434) MODEL(gemma4:e4b)
 */
public class Chess {
    static final int PORT = Integer.parseInt(env("PORT", "8787"));
    static final String OLLAMA = env("OLLAMA", "http://127.0.0.1:11434"), MODEL = env("MODEL", "gemma4:e4b");
    static final Path WEB = Path.of(env("WEB", "web")).toAbsolutePath().normalize();
    static final Path DATA = Path.of(env("DATA", "data")).toAbsolutePath().normalize();
    static final Map<String, String> TYPES = Map.of("html", "text/html; charset=utf-8", "js", "text/javascript; charset=utf-8", "wasm", "application/wasm", "json", "application/json", "png", "image/png", "webmanifest", "application/manifest+json", "txt", "text/plain; charset=utf-8");
    static final Pattern FEN = Pattern.compile("[1-8pnbrqkPNBRQK/]{15,80} [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \\d{1,3} \\d{1,4}");
    static final HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(3)).build();
    static final Semaphore llm = new Semaphore(1);   // 16GB 맥이라 답변은 한 번에 하나만 만든다
    static final Engine engine = new Engine(env("STOCKFISH", "stockfish"));

    static String env(String k, String d) { String v = System.getenv(k); return v == null || v.isBlank() ? d : v; }

    public static void main(String[] a) throws Exception {
        if (a.length > 0 && a[0].equals("password")) { setPassword(); return; }
        if (!Files.exists(DATA.resolve("password.txt")) || users().isEmpty()) { System.err.println("비밀번호가 없습니다. 먼저: server/install-mac.sh password"); System.exit(1); }
        loadTokens();
        // 이 맥 안에서만 열린다. 밖에서는 Tailscale Funnel을 거쳐 들어오고, API는 로그인해야 쓸 수 있다.
        HttpServer s = HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT), 0);
        s.setExecutor(Executors.newFixedThreadPool(16));
        s.createContext("/api/health", x -> handle(x, "GET", Chess::health));
        s.createContext("/api/login", x -> handle(x, "POST", Chess::login));
        s.createContext("/api/logout", x -> handle(x, "POST", Chess::logout));
        s.createContext("/api/password", x -> handle(x, "POST", Chess::password));
        s.createContext("/api/me", x -> handle(x, "GET", Chess::me));
        s.createContext("/api/analyze", x -> handle(x, "POST", Chess::analyze));
        s.createContext("/api/ask", x -> handle(x, "POST", Chess::ask));
        s.createContext("/api/state", x -> handle(x, x.getRequestMethod().equals("POST") ? "POST" : "GET", Chess::state));
        s.createContext("/api/archive", x -> handle(x, x.getRequestMethod().equals("POST") ? "POST" : "GET", Chess::archive));
        s.createContext("/api/push", x -> handle(x, x.getRequestMethod().equals("POST") ? "POST" : "GET", Push::api));
        s.createContext("/api/duels", x -> handle(x, x.getRequestMethod().equals("POST") ? "POST" : "GET", Chess::duels));
        s.createContext("/", x -> handle(x, "GET", Chess::file));
        Runtime.getRuntime().addShutdownHook(new Thread(engine::close));
        s.start();
        System.out.println("체스: http://localhost:" + PORT);
        System.out.println("Stockfish: " + (engine.ready() ? "준비됨" : "실행하지 못했습니다. 'brew install stockfish'를 확인해 주세요."));
        System.out.println("설명 모델 " + MODEL + ": " + (hasModel() ? "준비됨" : "찾지 못했습니다. Ollama가 켜져 있는지 확인해 주세요. 게임과 계산은 그대로 됩니다."));
    }

    interface Work { void run(HttpExchange x) throws Exception; }

    static void handle(HttpExchange x, String method, Work w) throws IOException {
        String path = x.getRequestURI().getPath();
        try {
            if (cors(x)) return;
            if (!x.getRequestMethod().equals(method)) { send(x, 405, Map.of("error", "method")); return; }
            // 다른 웹사이트가 몰래 호출하지 못하게 JSON 요청만 받는다
            String type = x.getRequestHeaders().getFirst("Content-Type");
            if (method.equals("POST") && (type == null || !type.startsWith("application/json"))) { send(x, 415, Map.of("error", "json only")); return; }
            if (path.startsWith("/api/") && !path.equals("/api/health") && !path.equals("/api/login") && user(x) == null) { send(x, 401, Map.of("error", "login")); return; }
            w.run(x);
        } catch (IllegalArgumentException | ClassCastException | NullPointerException e) {
            quiet(x, 400, "잘못된 요청입니다");
        } catch (Exception e) {
            System.err.println(x.getRequestURI() + " " + e);
            quiet(x, 502, String.valueOf(e.getMessage()));
        } finally { x.close(); }
    }

    /* ---------- 로그인: 허용된 이름만 들어온다. 처음에는 같이 쓰는 비밀번호로 들어오고, 각자 비밀번호를 정하면 그 이름은 그것으로만 들어온다 ----------
       data/users.txt     허용된 이름, 한 줄에 하나. 첫 줄이 주인(로그인이 생기기 전 기록을 이어받는다)
       data/password.txt  처음 들어올 때 쓰는 비밀번호를 되돌릴 수 없게 바꾼 값
       data/pw/<이름>.txt  각자 정한 비밀번호. 잊으면 이 파일을 지우고 처음 비밀번호로 다시 들어온다
       data/duel.txt      둘이 두기를 할 수 있는 이름. 없으면 users.txt의 첫 두 사람
       data/tokens.txt    로그인한 기기. 비밀번호를 바꾸면 모두 풀린다 */
    static final Set<String> ORIGINS = Set.of(env("ORIGIN", "https://nailseong.github.io").split(","));
    static final Map<String, String> tokens = new ConcurrentHashMap<>();   // sha256(토큰) → 이름

    static String norm(String s) { return java.text.Normalizer.normalize(s.trim(), java.text.Normalizer.Form.NFC); }

    static List<String> users() throws IOException {
        Path f = DATA.resolve("users.txt");
        if (!Files.exists(f)) return List.of();
        return Files.readAllLines(f).stream().map(Chess::norm).filter(x -> !x.isEmpty()).toList();
    }

    /** 둘이 두기를 할 수 있는 사람. 여기 없는 이름에게는 화면에도 보이지 않는다 */
    static List<String> duelers() throws IOException {
        Path f = DATA.resolve("duel.txt"); List<String> all = users();
        return Files.exists(f) ? Files.readAllLines(f).stream().map(Chess::norm).filter(all::contains).toList() : all.subList(0, Math.min(2, all.size()));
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
        Path f = users().contains(name) && Files.exists(own(name)) ? own(name) : DATA.resolve("password.txt");
        String[] p = Files.readString(f).trim().split(":");
        return java.security.MessageDigest.isEqual(hash(pw, HexFormat.of().parseHex(p[0])), HexFormat.of().parseHex(p[1]));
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

    /* 비밀번호가 짧아도 버티게, 5번 틀리면 새 로그인을 닫고 틀릴 때마다 닫는 시간을 두 배로 늘린다(1분 → 최대 하루).
       이미 들어온 기기는 계속 쓰고, 이 맥에서 직접 하는 로그인은 막지 않는다 */
    static int wrong = 0; static long closedUntil = 0;

    static synchronized long closed() { return Math.max(0, closedUntil - System.currentTimeMillis()); }

    static synchronized void missed() { if (++wrong >= 5) closedUntil = System.currentTimeMillis() + Math.min(86_400_000L, 60_000L << Math.min(11, wrong - 5)); }

    static synchronized void passed() { wrong = 0; closedUntil = 0; }

    static boolean local(HttpExchange x) {
        var h = x.getRequestHeaders();
        return String.valueOf(h.getFirst("Host")).matches("(localhost|127\\.0\\.0\\.1)(:\\d+)?") && !h.containsKey("X-Forwarded-For") && !h.containsKey("X-Forwarded-Host") && !h.containsKey("X-Forwarded-Proto");
    }

    static String bearer(HttpExchange x) { String a = x.getRequestHeaders().getFirst("Authorization"); return a != null && a.startsWith("Bearer ") ? a.substring(7) : null; }

    static String user(HttpExchange x) throws Exception {
        String t = bearer(x), n = t == null ? null : tokens.get(sha(t));
        if (n == null || !users().contains(n)) return null;
        seen.put(n, System.currentTimeMillis()); return n;
    }

    /** 한 번에 하나씩 확인한다. 동시에 여러 번 찔러서 잠금을 피하지 못하게 한다 */
    static final Object door = new Object();

    static void login(HttpExchange x) throws Exception {
        Map<?, ?> q = body(x);
        String name = norm((String) q.get("name")), pw = (String) q.get("password");
        synchronized (door) {
            long wait = local(x) ? 0 : closed();
            if (wait > 0) { long m = (wait + 59_999) / 60_000; send(x, 429, Map.of("error", "여러 번 틀려서 닫았어요. " + (m < 60 ? m + "분" : (m + 59) / 60 + "시간") + " 뒤에 다시 해 주세요.")); return; }
            boolean ok = pw.length() <= 200 && check(name, pw), known = users().contains(name);   // 어느 쪽이 틀렸는지는 알려주지 않는다
            if (!ok || !known) { missed(); send(x, 401, Map.of("error", "이름이나 비밀번호가 맞지 않아요.")); return; }
            passed();
        }
        String t = hex(random(32)); tokens.put(sha(t), name); saveTokens();
        send(x, 200, Map.of("name", name, "token", t, "owner", users().get(0).equals(name), "own", Files.exists(own(name)), "duel", duelers().contains(name)));
    }

    /** 내 비밀번호 정하기. 이미 정했으면 지금 비밀번호를 먼저 확인하고, 바꾸면 다른 기기는 모두 로그아웃된다 */
    static void password(HttpExchange x) throws Exception {
        Map<?, ?> q = body(x); String name = user(x), pw = (String) q.get("password"), old = q.get("old") instanceof String o ? o : "", mine = sha(bearer(x));
        if (pw.length() < 6 || pw.length() > 100) { send(x, 400, Map.of("error", "비밀번호는 6자 이상으로 정해 주세요.")); return; }
        synchronized (door) {
            if (Files.exists(own(name))) {
                if (!local(x) && closed() > 0) { send(x, 429, Map.of("error", "여러 번 틀려서 잠시 닫았어요. 나중에 다시 해 주세요.")); return; }
                if (old.length() > 200 || !check(name, old)) { missed(); send(x, 403, Map.of("error", "지금 비밀번호가 맞지 않아요.")); return; }
                passed();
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
        send(x, 200, Map.of("name", user(x), "own", Files.exists(own(user(x))), "duel", duelers().contains(user(x)), "stockfish", engine.ready(), "llm", hasModel(), "model", MODEL));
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
        byte[] b = Json.write(body).getBytes(StandardCharsets.UTF_8);
        x.getResponseHeaders().set("Content-Type", TYPES.get("json"));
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
        send(x, 200, Map.of("app", "pocket-chess", "login", true));
    }

    static boolean hasModel() {
        try {
            HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create(OLLAMA + "/api/tags")).timeout(Duration.ofSeconds(3)).build(), HttpResponse.BodyHandlers.ofString());
            for (Object m : (List<?>) ((Map<?, ?>) Json.read(r.body())).get("models")) if (MODEL.equals(((Map<?, ?>) m).get("name"))) return true;
        } catch (Exception ignored) { }
        return false;
    }

    static void analyze(HttpExchange x) throws Exception {
        Map<?, ?> q = body(x);
        String fen = (String) q.get("fen");
        if (!FEN.matcher(fen).matches() || fen.chars().filter(c -> c == 'K').count() < 1) throw new IllegalArgumentException("fen");
        send(x, 200, engine.analyze(fen, num(q.get("multipv"), 1, 1, 60), num(q.get("ms"), 300, 20, 5000), num(q.get("elo"), 0, 1320, 3190), num(q.get("depth"), 0, 1, 40)));
    }

    /** 진도, 레이팅, 두던 판, 질문 이력을 사람마다 파일 하나에 보관한다. 폰과 맥이 같은 기록을 쓴다 */
    static synchronized void state(HttpExchange x) throws Exception {
        Path file = DATA.resolve("users").resolve(java.net.URLEncoder.encode(user(x), StandardCharsets.UTF_8) + ".json");
        if (x.getRequestMethod().equals("POST")) {
            byte[] b = x.getRequestBody().readNBytes(4 * 1024 * 1024 + 1);
            if (b.length > 4 * 1024 * 1024 || !(Json.read(new String(b, StandardCharsets.UTF_8)) instanceof Map<?, ?> m) || !(m.get("done") instanceof Map)) throw new IllegalArgumentException("state");
            Files.createDirectories(file.getParent());
            Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
            Files.write(tmp, b);
            if (Files.exists(file)) Files.copy(file, file.resolveSibling(file.getFileName() + ".bak"), StandardCopyOption.REPLACE_EXISTING);
            Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            send(x, 200, Map.of("ok", true));
            return;
        }
        Path old = DATA.resolve("state.json");   // 로그인이 생기기 전 기록은 주인 것
        if (!Files.exists(file) && Files.exists(old) && users().get(0).equals(user(x))) { Files.createDirectories(file.getParent()); Files.copy(old, file); }
        byte[] b = Files.exists(file) ? Files.readAllBytes(file) : "{}".getBytes(StandardCharsets.UTF_8);
        x.getResponseHeaders().set("Content-Type", TYPES.get("json"));
        x.getResponseHeaders().set("Cache-Control", "no-store");
        x.sendResponseHeaders(200, b.length);
        x.getResponseBody().write(b);
    }

    static void write(Path file, String text) throws IOException {   // 쓰다가 꺼져도 앞 내용이 남게, 옆에 쓰고 바꿔 끼운다
        Files.createDirectories(file.getParent());
        Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
        Files.writeString(tmp, text); Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
    }

    /* ---------- 지난 판 보관함: 사람마다 파일 하나. 한 판은 id로 구분하고, 총평이 붙은 판을 총평 없는 판이 덮지 않는다 ---------- */
    static final int BIG = 4 * 1024 * 1024;

    static synchronized void archive(HttpExchange x) throws Exception {
        Path file = DATA.resolve("users").resolve(java.net.URLEncoder.encode(user(x), StandardCharsets.UTF_8) + ".games.json");
        Map<String, Object> all = new LinkedHashMap<>(); long top = 0;
        if (Files.exists(file)) for (Object o : (List<?>) Json.read(Files.readString(file))) { Map<?, ?> g = (Map<?, ?>) o; all.put(String.valueOf(g.get("id")), g); top = Math.max(top, ((Number) g.get("z")).longValue()); }
        if (x.getRequestMethod().equals("POST")) {
            byte[] b = x.getRequestBody().readNBytes(BIG + 1);
            if (b.length > BIG) throw new IllegalArgumentException("too large");
            long z = Math.max(top + 1, System.currentTimeMillis());
            for (Object o : (List<?>) ((Map<?, ?>) Json.read(new String(b, StandardCharsets.UTF_8))).get("games")) {
                Map<String, Object> g = new LinkedHashMap<>(); ((Map<?, ?>) o).forEach((k, v) -> g.put((String) k, v));
                String id = String.valueOf(g.get("id")); if (!(g.get("id") instanceof Number) || !(g.get("u") instanceof String)) throw new IllegalArgumentException("game");
                if (all.get(id) instanceof Map<?, ?> old && old.get("a") != null && g.get("a") == null) continue;
                g.put("z", z); all.put(id, g);
            }
            write(file, Json.write(all.values())); send(x, 200, Map.of("z", z)); return;
        }
        String q = x.getRequestURI().getQuery(); double from = q != null && q.matches("since=\\d{1,15}") ? Double.parseDouble(q.substring(6)) : 0;
        x.getResponseHeaders().set("Cache-Control", "no-store");
        send(x, 200, Map.of("games", all.values().stream().filter(o -> ((Number) ((Map<?, ?>) o).get("z")).doubleValue() > from).toList()));
    }

    /* ---------- 둘이 두기: 판의 상태와 시계는 서버가 갖는다. 규칙은 두 화면이 각자 확인하고, 서버는 차례와 순서를 지킨다 ----------
       st: ask(신청) on(두는 중) over(끝) no(거절). u: 둔 수. r: w b d. clk: 한 사람의 시간(ms), 0이면 제한 없음 */
    static final Map<String, Long> seen = new ConcurrentHashMap<>();
    static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");
    static Map<String, Map<String, Object>> duels;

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
        while (duels.size() > 200) duels.remove(duels.keySet().iterator().next());   // 끝난 판은 각자의 보관함에 남는다
        write(duelFile(), Json.write(duels.values()));
    }

    static void finish(Map<String, Object> d, String r, String why) { d.put("st", "over"); d.put("r", r); d.put("why", why); d.remove("ask"); d.remove("askBy"); }

    static String turn(Map<String, Object> d) { return ((List<?>) d.get("u")).size() % 2 == 0 ? "w" : "b"; }

    /** 지금 차례인 사람의 남은 시간. 첫 수를 두기 전에는 줄지 않는다 */
    static long left(Map<String, Object> d) { String s = turn(d); return lng(d, s + "ms") - (((List<?>) d.get("u")).size() < 2 ? 0 : System.currentTimeMillis() - lng(d, "at")); }

    static boolean flag(Map<String, Object> d) {
        if (!"on".equals(d.get("st")) || lng(d, "clk") == 0 || left(d) > 0) return false;
        String s = turn(d); d.put(s + "ms", 0); finish(d, s.equals("w") ? "b" : "w", "time"); return true;
    }

    static Map<String, Object> view(Map<String, Object> d, String me) {
        Map<String, Object> m = new LinkedHashMap<>(d); m.put("now", System.currentTimeMillis());
        String other = (String) (me.equals(d.get("w")) ? d.get("b") : d.get("w")); m.put("seen", System.currentTimeMillis() - seen.getOrDefault(other, 0L) < 15_000);
        return m;
    }

    static synchronized void duels(HttpExchange x) throws Exception {
        loadDuels(); String me = user(x), id = x.getRequestURI().getPath().replaceFirst("^/api/duels/?", "");
        x.getResponseHeaders().set("Cache-Control", "no-store");
        boolean post = x.getRequestMethod().equals("POST"); Map<?, ?> q = post ? body(x) : null;
        if (id.isEmpty()) {
            if (!post) {
                List<Object> mine = new ArrayList<>(), people = new ArrayList<>(); long now = System.currentTimeMillis();
                for (Map<String, Object> d : duels.values()) if (me.equals(d.get("w")) || me.equals(d.get("b"))) { if (flag(d)) saveDuel(d); if (Set.of("ask", "on").contains(d.get("st")) || now - lng(d, "t") < 7 * 86_400_000L) mine.add(view(d, me)); }
                List<String> can = duelers(); if (can.contains(me)) for (String n : can) if (!n.equals(me)) people.add(Map.of("name", n, "on", now - seen.getOrDefault(n, 0L) < 15_000));
                send(x, 200, Map.of("people", people, "games", mine)); return;
            }
            String to = norm((String) q.get("to")), side = String.valueOf(q.get("side"));
            if (to.equals(me) || !duelers().containsAll(List.of(me, to))) throw new IllegalArgumentException("to");
            for (Map<String, Object> d : duels.values()) if (Set.of("ask", "on").contains(d.get("st")) && Set.of(d.get("w"), d.get("b")).equals(Set.of(me, to))) { send(x, 409, Map.of("error", "이미 두고 있는 판이 있어요.", "id", d.get("id"))); return; }
            boolean white = side.equals("w") || !side.equals("b") && new java.security.SecureRandom().nextBoolean(); long clk = num(q.get("min"), 0, 0, 180) * 60_000L;
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("id", Long.toString(System.currentTimeMillis())); d.put("w", white ? me : to); d.put("b", white ? to : me); d.put("by", me); d.put("st", "ask"); d.put("u", new ArrayList<>());
            d.put("clk", clk); d.put("inc", num(q.get("inc"), 0, 0, 60) * 1000L); d.put("wms", clk); d.put("bms", clk); d.put("v", 0);
            duels.put((String) d.get("id"), d); saveDuel(d); Push.tell(to, d, me, "한 판 두자고 해요."); send(x, 200, view(d, me)); return;
        }
        Map<String, Object> d = duels.get(id);
        if (d == null || !me.equals(d.get("w")) && !me.equals(d.get("b"))) { send(x, 404, Map.of("error", "없는 판이에요.")); return; }
        if (flag(d)) saveDuel(d);
        if (!post) { Push.looking(me, id); send(x, 200, view(d, me)); return; }
        String act = (String) q.get("act"), st = (String) d.get("st"), my = me.equals(d.get("w")) ? "w" : "b", foe = my.equals("w") ? "b" : "w";
        @SuppressWarnings("unchecked") List<Object> u = (List<Object>) d.get("u");
        boolean on = st.equals("on"), ok = true; String news = null, other = foe.equals("w") ? (String) d.get("w") : (String) d.get("b");
        switch (act) {
            case "yes" -> { if (ok = st.equals("ask") && !me.equals(d.get("by"))) { d.put("st", "on"); d.put("at", System.currentTimeMillis()); news = other.equals(d.get("w")) ? "신청을 받았어요. 내 차례예요." : "신청을 받았어요."; } }
            case "no" -> { if (ok = st.equals("ask")) d.put("st", "no"); }
            case "move" -> {
                String mv = (String) q.get("u");
                if (u.size() == num(q.get("n"), -1, -1, 9999) + 1 && mv.equals(u.get(u.size() - 1))) break;   // 답을 못 받아 다시 보낸 같은 수
                if (ok = on && turn(d).equals(my) && u.size() == num(q.get("n"), -1, -1, 9999) && UCI.matcher(mv).matches()) {
                    if (lng(d, "clk") > 0) d.put(my + "ms", left(d) + (u.size() < 2 ? 0 : lng(d, "inc")));
                    u.add(mv); d.put("at", System.currentTimeMillis()); d.remove("ask"); d.remove("askBy");
                    String end = String.valueOf(q.get("end"));
                    if (end.equals("mate")) finish(d, my, "mate"); else if (Set.of("stalemate", "material", "fifty", "rep").contains(end)) finish(d, "d", end);
                    String san = q.get("san") instanceof String z && z.matches("[A-Za-z0-9+#=-]{2,8}") ? z : mv;
                    news = san + (end.equals("mate") ? ". 외통으로 졌어요." : d.get("st").equals("over") ? ". 비겼어요." : ". 내 차례예요.");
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
        send(x, ok ? 200 : 409, view(d, me));
    }

    static void ask(HttpExchange x) throws Exception {
        List<Object> msgs = new ArrayList<>();
        for (Object o : (List<?>) body(x).get("messages")) {
            Map<?, ?> m = (Map<?, ?>) o;
            String role = (String) m.get("role"), text = (String) m.get("content");
            if (!Set.of("system", "user", "assistant").contains(role) || text == null) throw new IllegalArgumentException("message");
            msgs.add(Map.of("role", role, "content", text));
        }
        if (msgs.isEmpty()) throw new IllegalArgumentException("empty");
        if (!llm.tryAcquire(60, TimeUnit.SECONDS)) throw new IOException("앞선 답변이 아직 끝나지 않았습니다");
        try {
            String req = Json.write(Map.of("model", MODEL, "stream", true, "think", false, "keep_alive", "30m", "messages", msgs,
                    "options", Map.of("temperature", 0.2, "num_ctx", 4096, "num_predict", 500)));
            HttpResponse<InputStream> r = http.send(HttpRequest.newBuilder(URI.create(OLLAMA + "/api/chat")).timeout(Duration.ofMinutes(2))
                    .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(req)).build(), HttpResponse.BodyHandlers.ofInputStream());
            // 폰에서 창을 닫으면 쓰기가 실패하고, 연결이 끊기면서 Ollama도 생성을 멈춘다
            try (BufferedReader in = new BufferedReader(new InputStreamReader(r.body(), StandardCharsets.UTF_8))) {
                if (r.statusCode() != 200) throw new IOException("Ollama " + r.statusCode() + " " + in.readLine());
                x.getResponseHeaders().set("Content-Type", TYPES.get("txt"));
                x.getResponseHeaders().set("Cache-Control", "no-store");
                x.sendResponseHeaders(200, 0);
                OutputStream out = x.getResponseBody();
                for (String l; (l = in.readLine()) != null; ) {
                    if (l.isBlank()) continue;
                    Map<?, ?> j = (Map<?, ?>) Json.read(l);
                    if (j.get("message") instanceof Map<?, ?> m && m.get("content") instanceof String t && !t.isEmpty()) { out.write(t.getBytes(StandardCharsets.UTF_8)); out.flush(); }
                    if (Boolean.TRUE.equals(j.get("done"))) break;
                }
            }
        } finally { llm.release(); }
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

    /* ---------- 푸시 알림(Web Push). 브라우저 회사의 서버로 암호화해서 보내면 그쪽이 기기에 띄운다. RFC 8030, 8188, 8291, 8292 ----------
       data/push-key.txt  이 서버의 서명 키. 처음 켤 때 만든다
       data/push.json     알림을 켠 기기 [{user, endpoint, p256dh, auth}] */
    static class Push {
        static final Pattern HOSTS = Pattern.compile(env("PUSH_HOSTS", "https://([a-z0-9-]+\\.)*(push\\.apple\\.com|fcm\\.googleapis\\.com|push\\.services\\.mozilla\\.com|notify\\.windows\\.com)/.+"));
        static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
        static final ExecutorService out = Executors.newSingleThreadExecutor(r -> { Thread t = new Thread(r); t.setDaemon(true); return t; });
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

        static void looking(String who, String id) { eyes.put(who + "/" + id, System.currentTimeMillis()); }

        /** 그 판을 지금 보고 있는 사람에게는 보내지 않는다 */
        static void tell(String to, Map<String, Object> d, String from, String text) {
            String id = (String) d.get("id"); if (System.currentTimeMillis() - eyes.getOrDefault(to + "/" + id, 0L) < 4000) return;
            out.execute(() -> {
                try {
                    load(); List<Map<String, Object>> l; synchronized (Push.class) { l = subs.stream().filter(s -> to.equals(s.get("user"))).toList(); }
                    for (Map<String, Object> s : l) post(s, Json.write(Map.of("title", from, "body", text, "tag", "duel-" + id, "url", "#duel-" + id)), "duel" + id);
                } catch (Exception e) { System.err.println("푸시 " + e); }
            });
        }

        static int post(Map<String, Object> s, String json, String topic) {
            try {
                String end = (String) s.get("endpoint"); URI u = URI.create(end);
                HttpResponse<String> r = http.send(HttpRequest.newBuilder(u).timeout(Duration.ofSeconds(15)).header("TTL", "86400").header("Urgency", "high").header("Topic", topic).header("Content-Encoding", "aes128gcm").header("Content-Type", "application/octet-stream")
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
                int v = Integer.parseInt(m.group(3)), cp = m.group(2).equals("cp") ? v : v > 0 ? 10000 - v : -10000 - v;   // 외통은 ±(10000 - 남은 수)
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
            if (d > 32) throw new IllegalArgumentException("deep");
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
