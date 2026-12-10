#!/usr/bin/env python3
"""Migraciones y pgTAP en un clúster nuevo, solo loopback. Requiere PostgreSQL y pgTAP."""
import argparse
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import tempfile

parser = argparse.ArgumentParser()
parser.add_argument('--upgrade-from-ref', help='Ensayar actualización desde una referencia Git local y su seed histórico')
parser.add_argument('--keep', action='store_true', help='Dejar el clúster encendido para pruebas de integración')
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
pg = Path(shutil.which('pg_config') or '/opt/homebrew/opt/postgresql@16/bin/pg_config')
bindir = Path(subprocess.check_output([str(pg), '--bindir'], text=True).strip())
work = Path(tempfile.mkdtemp(prefix='ago75-db-'))
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
(work / 'empty.pgpass').touch(mode=0o600)
env = {**os.environ, 'PGPASSFILE': str(work / 'empty.pgpass'), 'PGPASSWORD': ''}
print(f'Clúster aislado y logs: {work}', flush=True)
def run(command, log):
    result = subprocess.run([str(x) for x in command], cwd=root, env=env, capture_output=True, text=True)
    (work / log).write_text(result.stdout + '\n' + result.stderr)
    if result.returncode:
        raise RuntimeError(f'{log}: {result.stderr[-1800:]}')
    return result.stdout
running = False
success = False
try:
    run([bindir/'initdb', '-D', work/'data', '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], 'init.log')
    run([bindir/'pg_ctl', '-D', work/'data', '-l', work/'server.log', '-o', f'-p {port} -h 127.0.0.1 -k {work}', 'start'], 'start.log')
    running = True
    run([bindir/'createdb', '-h', work, '-p', port, '-U', 'postgres', 'ago75'], 'createdb.log')
    psql = [bindir/'psql', '-X', '-A', '-t', '-h', work, '-p', port, '-U', 'postgres', '-d', 'ago75', '-v', 'ON_ERROR_STOP=1']
    run(psql + ['-f', root/'scripts/db-local/bootstrap.sql'], 'bootstrap.log')
    migrations = sorted((root/'supabase/migrations').glob('*.sql'))
    def preparar_storage_local(migration):
        if migration.stem == '20261202090000_recogida_fundacion':
            # El bootstrap no tiene API de Storage: simular solo aquí el retiro
            # externo que debe hacerse antes de aplicar la migración alojada.
            run(psql + ['-c', "delete from storage.objects where bucket_id='entregas'; delete from storage.buckets where id='entregas';"], 'storage-retirado-local.log')
    if args.upgrade_from_ref:
        names = subprocess.check_output(['git','ls-tree','-r','--name-only',args.upgrade_from_ref,'--','supabase/migrations'],cwd=root,text=True).splitlines()
        for name in names:
            content = subprocess.check_output(['git','show',f'{args.upgrade_from_ref}:{name}'],cwd=root,text=True)
            old = work / Path(name).name
            old.write_text(content)
            preparar_storage_local(old)
            run(psql + ['-f', old], 'base-'+old.stem+'.log')
        oldseed = work/'seed-historico.sql'
        oldseed.write_text(subprocess.check_output(['git','show',f'{args.upgrade_from_ref}:supabase/seed.sql'],cwd=root,text=True))
        run(psql + ['-f', oldseed], 'seed-historico.log')
        snapshot = "select jsonb_build_object('pagos',(select jsonb_agg(to_jsonb(p)-'donante_id' order by id) from public.pagos p),'pedidos',(select jsonb_agg(to_jsonb(p)-'recogido_en'-'recogido_por' order by id) from public.pedidos p))"
        before = run(psql + ['-c', snapshot], 'antes.log')
        for migration in migrations:
            if str(migration.relative_to(root)) not in names:
                preparar_storage_local(migration)
                run(psql + ['-f', migration], migration.stem+'.log')
        after = run(psql + ['-c', snapshot], 'despues.log')
        if before != after:
            raise RuntimeError('La actualización alteró pagos o pedidos históricos. Revisar antes.log y despues.log')
        print('Actualización: pagos y pedidos históricos conservados',flush=True)
    else:
        for migration in migrations:
            preparar_storage_local(migration)
            run(psql + ['-f', migration], migration.stem+'.log')
        run(psql + ['-f', root/'supabase/seed.sql'], 'seed.log')
    total = 0
    for test in sorted((root/'supabase/tests/database').glob('*.sql')):
        output = run(psql + ['-f', test], test.stem+'.log')
        if re.search(r'^not ok\b|Looks like|No tests run', output, re.M):
            raise RuntimeError(f'pgTAP falló: {work / (test.stem+".log")}')
        count = len(re.findall(r'^ok \d+', output, re.M))
        if not count:
            raise RuntimeError(f'Sin aserciones: {test.name}')
        total += count
        print(f'{test.name}: {count} pasan', flush=True)
    print(f'Total: {total} aserciones. Logs: {work}', flush=True)
    success = True
    if args.keep:
        print(f'Clúster local: postgres://postgres@127.0.0.1:{port}/ago75', flush=True)
        print(f'Apagar: {bindir / "pg_ctl"} -D {work / "data"} stop', flush=True)
finally:
    if running and not (args.keep and success):
        run([bindir/'pg_ctl', '-D', work/'data', 'stop', '-m', 'fast'], 'stop.log')
