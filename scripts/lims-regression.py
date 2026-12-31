"""Run LIMS acceptance tests on a throwaway database. Compile server first."""
from contextlib import contextmanager
from pathlib import Path
import os
import secrets
import socket
import sqlite3
import subprocess
import sys
import tempfile
import json
import urllib.request
import urllib.error
import time

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def serve(env, folder):
    log = folder / 'server.log'
    with log.open('w') as output:
        proc = subprocess.Popen(['node', 'apps/server/dist/main.js'], env=env,
                                cwd=ROOT, stdout=output, stderr=subprocess.STDOUT)
        try:
            for _ in range(300):
                if proc.poll() is not None:
                    raise RuntimeError(log.read_text()[-1500:])
                if '[ssai-server] listening on' in log.read_text():
                    break
                time.sleep(.1)
            else:
                raise TimeoutError('test server startup')
            yield
        finally:
            proc.terminate()
            proc.wait(timeout=10)


with tempfile.TemporaryDirectory(prefix='lims-test-') as tmp:
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    env = dict(os.environ, SSAI_DATA_DIR=tmp, SSAI_DB_PATH=str(Path(tmp)/'app.db'),
               SSAI_SIGN_KEY=secrets.token_hex(32), PORT=str(port), LIMS_TEST_FIXTURES='1',
               SSAI_BASE=f'http://127.0.0.1:{port}/api', SSAI_AUTH_TTL='3600')

    def run(*args):
        subprocess.run(args, env=env, cwd=ROOT, check=True)

    run('node', 'scripts/lims-ui-test.cjs')
    run('node', 'scripts/lims-staff-authorization-test.cjs')
    with serve(dict(env, SSAI_AUTH_TTL='2'), Path(tmp)):
        login = urllib.request.Request(env['SSAI_BASE'] + '/auth/login',
            json.dumps(dict(account='lab01', password='Lab@1234')).encode(),
            headers={'Content-Type':'application/json'})
        with urllib.request.urlopen(login) as res:
            cookie = res.headers['Set-Cookie'].split(';')[0]
        me = urllib.request.Request(env['SSAI_BASE'] + '/auth/me', headers={'Cookie':cookie})
        with urllib.request.urlopen(me) as res:
            assert json.load(res)['data']['user']['account'] == 'lab01'
        time.sleep(2.1)
        try:
            urllib.request.urlopen(me)
        except urllib.error.HTTPError as e:
            assert e.code == 401
        else:
            raise RuntimeError('Expired session still valid')
        print('Session expiry passed')
    # Simulate a pre-review schema and existing customer changes before migrating.
    with sqlite3.connect(env['SSAI_DB_PATH']) as db:
        db.execute('ALTER TABLE lims_entrust DROP COLUMN review_status')
        db.execute("UPDATE lims_entrust SET no='WT202612280001' WHERE rowid=(SELECT min(rowid) FROM lims_entrust)")
        db.execute("UPDATE admin_user SET role_ids=? WHERE id='u-lab03'", ('["r-lab","r-lab-mgr"]',))
        db.execute("UPDATE admin_role SET perms=perms||' ' WHERE id='r-lab-mgr'")
    db.close()
    with serve(env, Path(tmp)):
        with sqlite3.connect(env['SSAI_DB_PATH']) as db:
            assert db.execute("SELECT role_ids FROM admin_user WHERE id='u-lab03'").fetchone()[0].startswith('[')
            assert db.execute("SELECT perms FROM admin_role WHERE id='r-lab-mgr'").fetchone()[0].endswith(' ')
        db.close()
        run('node', 'scripts/lims-access.mjs')
        run('node', 'scripts/lims-operations.mjs')
        run('node', 'scripts/e2e-lims.mjs')
        run(sys.executable, 'scripts/e2e-lims-review.py')
        run(sys.executable, 'scripts/e2e-lims-sample-doc.py')
