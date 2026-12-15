# Asks Codex's own app server for the plan limits. Prints the rateLimits object.
import json, queue, subprocess, sys, threading, time

proc = subprocess.Popen([sys.argv[1], 'app-server'], stdin=subprocess.PIPE,
                        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding='utf-8')
lines = queue.Queue()


def send(message):
    proc.stdin.write(json.dumps(message) + '\n')
    proc.stdin.flush()


# A thread reads the pipe, because Windows cannot select() on one.
def pump():
    for line in proc.stdout:
        lines.put(line)
    lines.put(None)


threading.Thread(target=pump, daemon=True).start()

try:
    send({'id': 1, 'method': 'initialize', 'params': {'clientInfo': {'name': 'switchboard', 'version': '1'}}})
    send({'method': 'initialized'})
    send({'id': 2, 'method': 'account/rateLimits/read'})
    end = time.time() + 30
    while time.time() < end:
        try:
            line = lines.get(timeout=1)
        except queue.Empty:
            continue
        if line is None:
            break
        reply = json.loads(line)
        if reply.get('id') == 2:
            print(json.dumps(reply.get('result', {}).get('rateLimits')))
            break
finally:
    proc.kill()
