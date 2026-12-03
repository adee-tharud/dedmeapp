"""Capture read-only CLI output, retaining JSON and suppressing credential patterns.

Usage: python3 scripts/capture-supabase-audit.py OUTPUT ARGS...
Only explicit read-only Supabase commands are allowed here.
"""
import json
import pathlib
import re
import subprocess
import sys

target = pathlib.Path(sys.argv[1])
args = sys.argv[2:]
allowed = [
    ['db', 'query'], ['db', 'advisors'], ['functions', 'list'],
    ['projects', 'list'], ['config', 'diff'], ['migration', 'list'],
    ['ssl-enforcement', 'get'], ['network-restrictions', 'get'],
]
if not (any(args[:len(prefix)] == prefix for prefix in allowed)
        or (args[:2] == ['config', 'pull'] and '--dry-run' in args)):
    raise SystemExit('Only the audit read commands are allowed.')

result = subprocess.run(['supabase', *args], capture_output=True, text=True, timeout=90)
def scrub(text):
    text = re.sub(r'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', '[REDACTED_JWT]', text)
    text = re.sub(r'\b(?:sb_secret_|sbp_|re_)[A-Za-z0-9_-]{16,}', '[REDACTED_SECRET]', text)
    text = re.sub(r'postgres(?:ql)?://[^\s"\']+', '[REDACTED_DB_URL]', text)
    return text

clean = scrub(result.stdout)
try:
    data = json.loads(clean)
except json.JSONDecodeError:
    data = {'output': clean, 'stderr': scrub(result.stderr), 'exit_code': result.returncode}
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text(json.dumps(data, indent=2) + '\n')
print(json.dumps({'file': str(target), 'exit_code': result.returncode,
                  'top_level_keys': list(data) if isinstance(data, dict) else None,
                  'stderr_tail': scrub(result.stderr)[-1000:]}))
raise SystemExit(result.returncode)
