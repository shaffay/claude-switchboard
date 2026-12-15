# Asks Codex's own app server for the plan limits. Prints the rateLimits object.
import json, select, subprocess, sys, time

proc = subprocess.Popen([sys.argv[1], 'app-server'], stdin=subprocess.PIPE,
                        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)


def send(message):
    proc.stdin.write(json.dumps(message) + '\n')
    proc.stdin.flush()


try:
    send({'id': 1, 'method': 'initialize', 'params': {'clientInfo': {'name': 'switchboard', 'version': '1'}}})
    send({'method': 'initialized'})
    send({'id': 2, 'method': 'account/rateLimits/read'})
    end = time.time() + 30
    while time.time() < end:
        if not select.select([proc.stdout], [], [], 1)[0]:
            continue
        line = proc.stdout.readline()
        if not line:
            break
        reply = json.loads(line)
        if reply.get('id') == 2:
            print(json.dumps(reply.get('result', {}).get('rateLimits')))
            break
finally:
    proc.kill()
