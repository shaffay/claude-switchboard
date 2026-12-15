# The Claude app's connectors, MCP servers and skills, as one MCP server that Codex, Grok Build and
# Antigravity start for themselves. It holds no login: each call is a file that Switchboard, inside
# the Claude app, reads and answers. Started by anything else, it offers no tools.
import json, os, re, sys, time, uuid

BOX = os.environ.get('SWITCHBOARD_BOX', '')
SKILLS = [one for one in os.environ.get('SWITCHBOARD_SKILLS', '').split(os.pathsep) if one]
WAIT_SECONDS = 280
MAX_SKILLS = 12
TEXT = {'type': 'string'}

TOOLS = [
    {
        'name': 'find_tools',
        'description': "Search the person's connectors and MCP servers from the Claude app (mail, calendar, drive, issue trackers, databases, browsers and so on). Returns matching tools with their input schemas. Call with no query to list the servers.",
        'inputSchema': {'type': 'object', 'properties': {'query': {**TEXT, 'description': 'What you need to do, or a server name'}}},
        'annotations': {'readOnlyHint': True},
    },
    {
        'name': 'call_tool',
        'description': 'Run one tool that find_tools returned, with the arguments its schema asks for.',
        'inputSchema': {'type': 'object', 'properties': {'name': {**TEXT, 'description': 'The full name, as find_tools gave it'}, 'arguments': {'type': 'object'}}, 'required': ['name']},
    },
    {
        'name': 'find_skills',
        'description': "Search the person's Claude skills: written instructions for particular kinds of work. Returns names, what each is for, and the SKILL.md to read and follow. Use it before starting work that a skill may cover.",
        'inputSchema': {'type': 'object', 'properties': {'query': {**TEXT, 'description': 'The kind of work'}}, 'required': ['query']},
        'annotations': {'readOnlyHint': True},
    },
]


def ask(kind, body):
    """Hands a request to the Claude app and waits for its answer."""
    name = uuid.uuid4().hex
    path = os.path.join(BOX, name)
    with open(path + '.tmp', 'w', encoding='utf-8') as out:
        json.dump({'kind': kind, **body}, out)
    os.replace(path + '.tmp', path + '.ask')
    end = time.time() + WAIT_SECONDS
    while time.time() < end:
        try:
            with open(path + '.answer', encoding='utf-8') as found:
                answer = json.load(found)
        except (FileNotFoundError, ValueError):
            time.sleep(0.05)
            continue
        os.remove(path + '.answer')
        return answer
    return {'text': 'The Claude app did not answer in time.', 'isError': True}


def skill_files():
    seen = set()
    for root in SKILLS:
        for folder, inside, files in os.walk(root):
            inside[:] = [one for one in inside if one not in ('node_modules', '.git')]
            if 'SKILL.md' in files:
                name = os.path.basename(folder)
                if name not in seen:
                    seen.add(name)
                    yield name, os.path.join(folder, 'SKILL.md')


def find_skills(query):
    words = [one for one in re.findall(r'[a-z0-9]+', query.lower()) if len(one) > 2]
    rows = []
    for name, path in skill_files():
        try:
            with open(path, encoding='utf-8', errors='replace') as file:
                head = file.read(3000)
        except OSError:
            continue
        match = re.search(r'^description:\s*(.+?)(?=\n[\w-]+:|\n---)', head, re.S | re.M)
        about = re.sub(r'\s+', ' ', match.group(1)).strip('>|"\' ') if match else ''
        score = sum(4 * (word in name.lower()) + (word in about.lower()) for word in words)
        if score:
            rows.append((score, name, about[:300], path))
    rows.sort(key=lambda row: -row[0])
    return '\n'.join(f'- {name}: {about}\n  {path}' for _, name, about, path in rows[:MAX_SKILLS]) or 'No skill matches.'


def call(name, args):
    if name == 'find_skills':
        return {'text': find_skills(str(args.get('query', '')))}
    if name == 'find_tools':
        return ask('find', {'query': str(args.get('query', ''))})
    if name == 'call_tool':
        inner = args.get('arguments')
        if isinstance(inner, str):
            inner = json.loads(inner or '{}')
        return ask('call', {'name': str(args.get('name', '')), 'args': inner or {}})
    return {'text': f'No tool named {name}.', 'isError': True}


def handle(message):
    method, params = message.get('method'), message.get('params') or {}
    if method == 'initialize':
        return {'protocolVersion': params.get('protocolVersion', '2025-06-18'), 'capabilities': {'tools': {}}, 'serverInfo': {'name': 'claude', 'version': '1'}}
    if method == 'tools/list':
        return {'tools': TOOLS if BOX and os.path.isdir(BOX) else []}
    if method == 'tools/call':
        try:
            done = call(params.get('name'), params.get('arguments') or {})
        except Exception as error:  # one bad call must not end the server
            done = {'text': f'The call failed: {error}', 'isError': True}
        return {'content': done.get('content') or [{'type': 'text', 'text': str(done.get('text', ''))}], 'isError': bool(done.get('isError'))}
    if method in ('ping', 'resources/list', 'resources/templates/list', 'prompts/list'):
        return {'resources/list': {'resources': []}, 'resources/templates/list': {'resourceTemplates': []}, 'prompts/list': {'prompts': []}}.get(method, {})
    return None


for line in sys.stdin:
    try:
        message = json.loads(line)
    except ValueError:
        continue
    if 'id' not in message or 'method' not in message:
        continue
    result = handle(message)
    reply = {'result': result} if result is not None else {'error': {'code': -32601, 'message': 'Not supported'}}
    sys.stdout.write(json.dumps({'jsonrpc': '2.0', 'id': message['id'], **reply}) + '\n')
    sys.stdout.flush()
