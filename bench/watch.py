#!/usr/bin/env python3
"""질문지(bench/questions.json)가 바뀔 때마다 비교 테스트를 자동으로 다시 돌린다.
사용: python3 bench/watch.py gemma4:e4b      멈추기: Ctrl+C
질문지가 2시간 동안 바뀌지 않으면 스스로 끝난다. bench.py 말고는 아무것도 실행하지 않는다."""
import hashlib, json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
Q, STATUS = os.path.join(HERE, "questions.json"), os.path.join(HERE, "results", "status.json")
models = sys.argv[1:] or ["gemma4:e4b"]


def status(**k):
    os.makedirs(os.path.dirname(STATUS), exist_ok=True)
    json.dump({**k, "models": models, "at": time.strftime("%H:%M:%S")}, open(STATUS, "w", encoding="utf-8"), ensure_ascii=False)


last, since = None, time.time()
print("질문지를 지켜보는 중입니다. 멈추려면 Ctrl+C")
try:
    while time.time() - since < 7200:
        raw = open(Q, "rb").read()
        now = hashlib.sha1(raw).hexdigest()
        if now != last:
            try:
                v = json.loads(raw).get("version", 1)
            except ValueError:  # 아직 쓰는 중
                time.sleep(2)
                continue
            last, since = now, time.time()
            print(f"\n질문지 v{v} 시험 시작")
            status(version=v, state="running")
            r = subprocess.run([sys.executable, os.path.join(HERE, "bench.py"), *models, "--fresh"])
            status(version=v, state="done" if r.returncode == 0 else "failed")
            print("\n다음 질문지를 기다립니다.")
        time.sleep(5)
    print("2시간 동안 바뀐 것이 없어 끝냅니다.")
except KeyboardInterrupt:
    print("\n끝냅니다.")
