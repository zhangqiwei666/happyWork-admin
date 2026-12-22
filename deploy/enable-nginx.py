"""Add one scoped include, keep a timestamped backup, validate before reload."""
import datetime
import pathlib
import shutil
import subprocess

config = pathlib.Path('/etc/nginx/nginx.conf')
include = '        include /etc/nginx/miniapp.locations.conf;'
text = config.read_text()
if include not in text:
    anchor = '        ssl_certificate_key "/etc/pki/tls/certs/aiballs.cn.key";'
    if text.count(anchor) != 1:
        raise SystemExit('Expected unique HTTPS certificate anchor; no configuration changed.')
    backup = str(config) + '.miniapp-backup-' + datetime.datetime.now().strftime('%Y%m%d%H%M%S')
    shutil.copy2(config, backup)
    config.write_text(text.replace(anchor, anchor + '\n' + include, 1))
    result = subprocess.run(['nginx', '-t'])
    if result.returncode:
        shutil.copy2(backup, config)
        raise SystemExit('Validation failed; original nginx configuration restored.')
    print('NGINX_BACKUP=' + backup)
else:
    subprocess.run(['nginx', '-t'], check=True)
subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
