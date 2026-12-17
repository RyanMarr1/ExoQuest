import os
import sys
import mysql.connector
from dotenv import load_dotenv

load_dotenv()  # reads .env if present; real environment variables still win

# Same connection settings as seed_database.py
DB_CONFIG = {
    'host': os.environ.get('DB_HOST', 'localhost'),
    'user': os.environ.get('DB_USER', 'root'),
    'password': os.environ.get('DB_PASSWORD', ''),
    'database': os.environ.get('DB_NAME', 'exoquest'),
    'raise_on_warnings': False,
    'connect_timeout': 10,
}


# Split a .sql file into single statements, handling DELIMITER lines,
# quoted strings and comments (like the mysql CLI does)
def split_sql(text):
    statements = []
    buf = ''
    delimiter = ';'
    quote = None
    in_comment = False

    for line in text.splitlines():
        # DELIMITER is a mysql CLI command, not SQL, so just switch and skip it
        if quote is None and not in_comment and line.strip().upper().startswith('DELIMITER '):
            delimiter = line.split()[1]
            continue

        i = 0
        while i < len(line):
            ch = line[i]

            # inside /* ... */ just look for the end
            if in_comment:
                if line.startswith('*/', i):
                    in_comment = False
                    i += 2
                else:
                    i += 1
                continue

            # inside a quoted string copy everything until the matching quote
            if quote:
                buf += ch
                if ch == '\\' and i + 1 < len(line):
                    buf += line[i + 1]
                    i += 2
                    continue
                if ch == quote:
                    quote = None
                i += 1
                continue

            if line.startswith('/*', i):
                in_comment = True
                buf += ' '
                i += 2
            elif line.startswith('--', i) and (i + 2 == len(line) or line[i + 2] in ' \t'):
                # "-- " comment runs to the end of the line
                break
            elif ch == '#':
                # mysql also treats # as a comment to the end of the line
                break
            elif line.startswith(delimiter, i):
                if buf.strip():
                    statements.append(buf.strip())
                buf = ''
                i += len(delimiter)
            else:
                if ch in ("'", '"', '`'):
                    quote = ch
                buf += ch
                i += 1

        buf += '\n'

    if buf.strip():
        statements.append(buf.strip())
    return statements


def main():
    args = sys.argv[1:]
    dry_run = '--dry-run' in args
    files = [a for a in args if a != '--dry-run']
    if len(files) != 1:
        print('Usage: python run_sql.py [--dry-run] path/to/file.sql')
        raise SystemExit(1)

    path = files[0]
    if not os.path.isfile(path):
        print(f'File not found: {path}')
        raise SystemExit(1)

    with open(path, encoding='utf-8-sig') as f:
        statements = split_sql(f.read())
    total = len(statements)

    # dry run only prints what would be sent, no database needed
    if dry_run:
        for n, sql in enumerate(statements, 1):
            print(f'--- [{n}] ---')
            print(sql)
        print(f'Parsed {total} statements (dry run, nothing executed).')
        return

    if not DB_CONFIG['password']:
        print('DB_PASSWORD is not set. Copy .env.example to .env and fill it in (or export DB_PASSWORD=...).')
        raise SystemExit(1)

    print(f"Connecting to {DB_CONFIG['host']}/{DB_CONFIG['database']} as {DB_CONFIG['user']}...")
    try:
        conn = mysql.connector.connect(**DB_CONFIG)
    except Exception as e:
        print(f'Could not connect: {e}')
        print('Check the values in .env and that your IP is in the Cloud SQL authorized networks.')
        raise SystemExit(1)

    conn.autocommit = True
    cursor = conn.cursor(buffered=True)

    for n, sql in enumerate(statements, 1):
        first = sql.splitlines()[0][:70]
        try:
            cursor.execute(sql)
        except Exception as e:
            print(f'[{n}/{total}] FAILED: {first}')
            print(f'  MySQL error: {e}')
            print(f'Stopped after {n - 1} of {total} statements.')
            cursor.close()
            conn.close()
            raise SystemExit(1)
        print(f'[{n}/{total}] OK  {first}')

    cursor.close()
    conn.close()
    print(f"Done: all {total} statements ran on {DB_CONFIG['database']}.")


if __name__ == '__main__':
    main()
