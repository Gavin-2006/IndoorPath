"""Initialize a dedicated development database in the existing local MySQL 8 container."""
from pathlib import Path
import secrets
import subprocess

directory = Path(__file__).resolve().parents[1] / 'config'
config = directory / 'application-mysql.properties'
if config.exists():
    raise SystemExit('Local config exists. No changes made.')

def mysql(sql):
    return subprocess.run(['docker', 'exec', '-i', 'mysql', 'sh', '-c',
        'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysql -uroot --default-character-set=utf8mb4 -N -B'],
        input=sql, text=True, capture_output=True, check=True).stdout.strip()

if mysql("SHOW DATABASES LIKE 'indoorpath'; SELECT 1 FROM mysql.user WHERE user='indoorpath_dev';"):
    raise SystemExit('Database or account already exists. No changes made.')
directory.mkdir(mode=0o700, exist_ok=True)
password = secrets.token_hex(32)
with config.open('x') as file:
    config.chmod(0o600)
    file.write('spring.datasource.url=jdbc:mysql://127.0.0.1:3306/indoorpath?sslMode=REQUIRED&connectionTimeZone=UTC&forceConnectionTimeZoneToSession=true\n'
               'spring.datasource.username=indoorpath_dev\n'
               'spring.datasource.password=' + password + '\n')
mysql(f"""
CREATE DATABASE indoorpath CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs;
CREATE USER 'indoorpath_dev'@'%' IDENTIFIED BY '{password}' REQUIRE SSL;
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX, ALTER, REFERENCES ON indoorpath.* TO 'indoorpath_dev'@'%';
""")
print('Created indoorpath and its local migration account.')
