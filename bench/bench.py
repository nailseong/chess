#!/usr/bin/env python3
"""체스 질문 30개를 로컬 모델들에게 묻고 결과를 bench/results 에 남긴다.
사용: python3 bench/bench.py gemma4:e4b qwen3.5:9b [--limit 5] [--fresh]
이미 답한 질문은 건너뛰므로 중간에 멈췄다 다시 실행해도 된다."""
import json, os, re, statistics, sys, time, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "results")
URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
SAN = re.compile(r"(?<![A-Za-z0-9])(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBN])?)(?![0-9a-z])")
bare = lambda s: re.sub(r"[+#!?]", "", s)


def call(body, timeout=600):
    req = urllib.request.Request(URL + "/api/chat", json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def ask(model, system, q):
    body = {"model": model, "stream": False, "think": False, "keep_alive": "10m",
            "messages": [{"role": "system", "content": system},
                         {"role": "user", "content": f"{q['facts']}\n\n[질문] {q['question']}"}],
            "options": {"temperature": 0.2, "seed": 7, "num_ctx": 4096, "num_predict": 500}}
    t = time.time()
    r = call(body)
    text = r["message"]["content"].strip()
    first = re.split(r"(?<=[.!?다요])\s", text)[0] if text else ""
    miss = [m for m in q.get("must", []) if not re.search(m, text)]
    if q["kind"] == "비교" and bare(q["best"]) not in bare(first):
        miss.append("첫 문장에 정답 " + q["best"])
    ok = {bare(m) for m in q["allowed"]}
    return {"id": q["id"], "kind": q["kind"], "question": q["question"], "answer": text,
            "seconds": round(time.time() - t, 1),
            "tok_s": round(r.get("eval_count", 0) / max(r.get("eval_duration", 1) / 1e9, 1e-9), 1),
            "tokens": r.get("eval_count", 0),
            "invented": sorted({m for m in SAN.findall(text) if bare(m) not in ok}),
            "miss": miss,
            "foreign": bool(re.search(r"[\u4e00-\u9fff\u3040-\u30ff]", text)),
            "cut": r.get("done_reason") == "length"}


def main():
    args = sys.argv[1:]
    limit = int(args[args.index("--limit") + 1]) if "--limit" in args else None
    models = [a for i, a in enumerate(args) if not a.startswith("--") and (i == 0 or args[i - 1] != "--limit")]
    if not models:
        sys.exit(__doc__)
    data = json.load(open(os.path.join(HERE, "questions.json"), encoding="utf-8"))
    qs = data["questions"][:limit]
    global OUT
    OUT = os.path.join(HERE, "results", f"v{data.get('version', 1)}")
    if "--done" in args:  # 모두 답했으면 0으로 끝난다
        p = os.path.join(OUT, re.sub(r"[^\w.-]", "_", models[0]) + ".json")
        sys.exit(0 if os.path.exists(p) and len(json.load(open(p, encoding="utf-8"))) >= len(qs) else 1)
    os.makedirs(OUT, exist_ok=True)
    res = {}
    for model in models:
        path = os.path.join(OUT, re.sub(r"[^\w.-]", "_", model) + ".json")
        old = json.load(open(path, encoding="utf-8")) if os.path.exists(path) and "--fresh" not in args else []
        got = {a["id"]: a for a in old}
        print(f"\n== {model}")
        try:
            todo = any(q["id"] not in got for q in qs)
            if todo:
                call({"model": model, "messages": [], "keep_alive": "10m"})  # 불러오는 시간은 재지 않는다
            for q in qs:
                if q["id"] in got:
                    continue
                a = got[q["id"]] = ask(model, data["system"], q)
                with open(path, "w", encoding="utf-8") as f:
                    json.dump(sorted(got.values(), key=lambda x: x["id"]), f, ensure_ascii=False, indent=1)
                note = (" 지어낸 수: " + ", ".join(a["invented"]) if a["invented"] else "") + (" 빠진 핵심: " + ", ".join(a["miss"]) if a["miss"] else "") + (" 한자/일본어 섞임" if a["foreign"] else "")
                print(f"{q['id']:>2}/{len(qs)} {a['seconds']:>5}초 {a['tok_s']:>5}토큰/초{note}", flush=True)
            if todo:
                call({"model": model, "messages": [], "keep_alive": 0})  # 다음 모델을 위해 메모리에서 내린다
        except urllib.error.HTTPError as e:
            print("Ollama 오류:", e.code, e.read().decode(errors="replace")[:300])
        except (urllib.error.URLError, TimeoutError) as e:
            sys.exit(f"Ollama에 연결하지 못했습니다: {e}")
        res[model] = {i: a for i, a in got.items() if i <= len(qs)}

    L = ["# 체스 설명 모델 비교", "", "| 모델 | 답한 질문 | 핵심 이유를 말한 답 | 답변 시간(중앙값) | 가장 느린 답 | 토큰/초 | 지어낸 수가 있는 답 | 한자/일본어 | 잘린 답 |", "|---|---|---|---|---|---|---|---|---|"]
    for m, r in res.items():
        v = list(r.values())
        if not v:
            L.append(f"| {m} | 0 | - | - | - | - | - | - | - |")
            continue
        s = [a["seconds"] for a in v]
        L.append(f"| {m} | {len(v)} | {sum(not a['miss'] for a in v)} | {statistics.median(s)}초 | {max(s)}초 | {statistics.median(a['tok_s'] for a in v):.0f} | "
                 f"{sum(bool(a['invented']) for a in v)} | {sum(a['foreign'] for a in v)} | {sum(a['cut'] for a in v)} |")
    L += ["", "지어낸 수는 자료에 없는 기물 이동 표기를 자동으로 찾은 것입니다. 이미 판에 있는 기물을 가리킨 표기도 잡힐 수 있으니 답을 함께 확인하세요."]
    for q in qs:
        L += ["", f"## {q['id']}. [{q['kind']}] {q['question']}", "", f"엔진 최선수: {q['best']}"]
        for m, r in res.items():
            if q["id"] in r:
                L += ["", f"**{m}**", "", r[q["id"]]["answer"]]
    rp = os.path.join(OUT, "report.md")
    open(rp, "w", encoding="utf-8").write("\n".join(L) + "\n")
    print("\n" + "\n".join(L[2:4 + len(res)]) + f"\n\n전체 답변: {rp}")


if __name__ == "__main__":
    main()
