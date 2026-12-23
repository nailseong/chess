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
 * 포켓 체스 서버. 의존성 없이 JDK 17 이상에서 바로 실행한다: java PocketChess.java
 * 화면(web/)을 내려주고, Stockfish로 계산하고, Ollama에 설명을 맡긴다.
 *
 * 환경 변수: PORT(8787) STOCKFISH(stockfish) THREADS(4) HASH_MB(256) OLLAMA(http://127.0.0.1:11434) MODEL(gemma4:e4b)
 */
public class PocketChess {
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
        s.setExecutor(Executors.newFixedThreadPool(8));
        s.createContext("/api/health", x -> handle(x, "GET", PocketChess::health));
        s.createContext("/api/login", x -> handle(x, "POST", PocketChess::login));
        s.createContext("/api/logout", x -> handle(x, "POST", PocketChess::logout));
        s.createContext("/api/me", x -> handle(x, "GET", PocketChess::me));
        s.createContext("/api/analyze", x -> handle(x, "POST", PocketChess::analyze));
        s.createContext("/api/ask", x -> handle(x, "POST", PocketChess::ask));
        s.createContext("/api/state", x -> handle(x, x.getRequestMethod().equals("POST") ? "POST" : "GET", PocketChess::state));
        s.createContext("/", x -> handle(x, "GET", PocketChess::file));
        Runtime.getRuntime().addShutdownHook(new Thread(engine::close));
        s.start();
        System.out.println("포켓 체스: http://localhost:" + PORT);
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

    /* ---------- 로그인: 비밀번호는 같이 쓰고 이름으로 사람을 구분한다. 허용된 이름만 들어온다 ----------
       data/users.txt     허용된 이름, 한 줄에 하나. 첫 줄이 주인(로그인이 생기기 전 기록을 이어받는다)
       data/password.txt  비밀번호를 되돌릴 수 없게 바꾼 값
       data/tokens.txt    로그인한 기기. 비밀번호를 바꾸면 모두 풀린다 */
    static final Set<String> ORIGINS = Set.of(env("ORIGIN", "https://nailseong.github.io").split(","));
    static final Map<String, String> tokens = new ConcurrentHashMap<>();   // sha256(토큰) → 이름

    static String norm(String s) { return java.text.Normalizer.normalize(s.trim(), java.text.Normalizer.Form.NFC); }

    static List<String> users() throws IOException {
        Path f = DATA.resolve("users.txt");
        if (!Files.exists(f)) return List.of();
        return Files.readAllLines(f).stream().map(PocketChess::norm).filter(x -> !x.isEmpty()).toList();
    }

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
            Files.write(DATA.resolve("users.txt"), Arrays.stream(c.readLine("들어올 수 있는 이름 (쉼표로 구분, 첫 사람이 주인): ").split(",")).map(PocketChess::norm).filter(x -> !x.isEmpty()).toList());
        }
        while (true) {
            String a = new String(c.readPassword("같이 쓸 비밀번호 (4자 이상, 화면에 보이지 않습니다): "));
            if (a.length() < 4) { System.out.println("4자 이상으로 정해 주세요."); continue; }
            if (!a.equals(new String(c.readPassword("한 번 더: ")))) { System.out.println("서로 다릅니다. 다시 입력해 주세요."); continue; }
            savePassword(a); System.out.println("저장했습니다. 들어올 수 있는 이름: " + String.join(", ", users())); return;
        }
    }

    static void savePassword(String pw) throws Exception {
        byte[] salt = random(16);
        secret(DATA.resolve("password.txt"), hex(salt) + ":" + hex(hash(pw, salt)));
        secret(DATA.resolve("tokens.txt"), "");
    }

    static synchronized boolean check(String pw) throws Exception {
        String[] p = Files.readString(DATA.resolve("password.txt")).trim().split(":");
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
        return n != null && users().contains(n) ? n : null;
    }

    /** 한 번에 하나씩 확인한다. 동시에 여러 번 찔러서 잠금을 피하지 못하게 한다 */
    static final Object door = new Object();

    static void login(HttpExchange x) throws Exception {
        Map<?, ?> q = body(x);
        String name = norm((String) q.get("name")), pw = (String) q.get("password");
        synchronized (door) {
            long wait = local(x) ? 0 : closed();
            if (wait > 0) { long m = (wait + 59_999) / 60_000; send(x, 429, Map.of("error", "여러 번 틀려서 닫았어요. " + (m < 60 ? m + "분" : (m + 59) / 60 + "시간") + " 뒤에 다시 해 주세요.")); return; }
            boolean ok = pw.length() <= 200 && check(pw), known = users().contains(name);   // 어느 쪽이 틀렸는지는 알려주지 않는다
            if (!ok || !known) { missed(); send(x, 401, Map.of("error", "이름이나 비밀번호가 맞지 않아요.")); return; }
            passed();
        }
        String t = hex(random(32)); tokens.put(sha(t), name); saveTokens();
        send(x, 200, Map.of("name", name, "token", t, "owner", users().get(0).equals(name)));
    }

    static void logout(HttpExchange x) throws Exception { tokens.remove(sha(bearer(x))); saveTokens(); send(x, 200, Map.of("ok", true)); }

    static void me(HttpExchange x) throws Exception {
        send(x, 200, Map.of("name", user(x), "stockfish", engine.ready(), "llm", hasModel(), "model", MODEL));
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
