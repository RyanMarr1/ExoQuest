import os
import mysql.connector
import pandas as pd
from dotenv import load_dotenv

load_dotenv()  # reads .env if present; real environment variables still win

# 1. Database Connection Configuration
# Same environment variables as app.py (DB_HOST, DB_USER, DB_PASSWORD, DB_NAME)
DB_CONFIG = {
    'host': os.environ.get('DB_HOST', 'localhost'),
    'user': os.environ.get('DB_USER', 'root'),
    'password': os.environ.get('DB_PASSWORD', ''),
    'database': os.environ.get('DB_NAME', 'exoquest'),
    'raise_on_warnings': False,
}
if not DB_CONFIG['password']:
  print('DB_PASSWORD is not set. Copy .env.example to .env and fill it in (or export DB_PASSWORD=...).')
  raise SystemExit(1)

print('Connecting to MySQL database...')
conn = mysql.connector.connect(**DB_CONFIG)
# buffered=True prevents 'Unread result found' errors automatically
cursor = conn.cursor(buffered=True)

# 2. Load Datasets via Pandas
print('Loading CSV files...')
ps_df = pd.read_csv('data/PSCompPars_2026.10.28_15.17.25.csv', comment='#')
hwc_df = pd.read_csv('data/hwc_table_all.csv')
hwc_df.columns = [c.strip() for c in hwc_df.columns]


# Helper function to safely parse floats
def safe_float(val, min_val=None, max_val=None):
  try:
    if pd.isna(val):
      return None
    f = float(val)
    if min_val is not None and f < min_val:
      return min_val
    if max_val is not None and f > max_val:
      return max_val
    return f
  except:
    return None


def safe_int(val):
  try:
    if pd.isna(val):
      return None
    return int(val)
  except:
    return None


def distance_ly(sy_dist):
  # sy_dist is in parsecs; 1 parsec ≈ 3.26156 light years
  pc = safe_float(sy_dist)
  return round(pc * 3.26156, 1) if pc is not None else None


def eq_temp(pl_eqt):
  t = safe_float(pl_eqt)
  return round(t, 1) if t is not None else None


# Ensure supplementary columns exist (distance, discovery year, equilibrium temp)
def ensure_column(table, column, definition):
  cursor.execute(
      """
        SELECT COUNT(*) FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s AND COLUMN_NAME = %s
    """,
      (table, column),
  )
  if cursor.fetchone()[0] == 0:
    print(f'Adding column {table}.{column}...')
    cursor.execute(f'ALTER TABLE {table} ADD COLUMN {column} {definition}')


ensure_column('Host_Stars', 'distance_ly', 'DOUBLE NULL')
ensure_column('Planets', 'discovery_year', 'INT NULL')
ensure_column('Planets', 'equilibrium_temp', 'DOUBLE NULL')
conn.commit()


# 3. Populate Host_Stars and Planets from NASA Exoplanet dataset
print(
    'Populating Host_Stars and Planets tables from NASA Exoplanet dataset...'
)

unique_stars = (
    ps_df[['hostname', 'st_spectype', 'st_rad', 'st_mass', 'st_teff', 'sy_dist']]
    .drop_duplicates(subset=['hostname'])
    .head(1500)
)

star_name_to_id = {}

for _, row in unique_stars.iterrows():
  hostname = str(row['hostname'])

  cursor.execute('SELECT star_id FROM Host_Stars WHERE star_name = %s', (hostname,))
  existing_star = cursor.fetchone()

  dist = distance_ly(row['sy_dist'])

  if existing_star:
    star_name_to_id[hostname] = existing_star[0]
    cursor.execute(
        'UPDATE Host_Stars SET distance_ly = %s WHERE star_id = %s',
        (dist, existing_star[0]),
    )
  else:
    cursor.execute(
        """
            INSERT INTO Host_Stars (star_name, stellar_type, stellar_radius, stellar_mass, stellar_temperature, distance_ly)
            VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (
            hostname,
            str(row['st_spectype']) if pd.notna(row['st_spectype']) else 'Unknown',
            safe_float(row['st_rad'], max_val=10000.0),
            safe_float(row['st_mass'], max_val=1000.0),
            safe_float(row['st_teff'], max_val=100000.0),
            dist,
        ),
    )
    star_name_to_id[hostname] = cursor.lastrowid

conn.commit()
print(f'Processed {len(star_name_to_id)} host stars.')

planet_name_to_id = {}
ps_planets = ps_df.head(2500)

for _, row in ps_planets.iterrows():
  hostname = str(row['hostname'])
  if hostname not in star_name_to_id:
    continue

  star_id = star_name_to_id[hostname]
  planet_name = str(row['pl_name'])
  disc_year = safe_int(row.get('disc_year'))
  eqt = eq_temp(row.get('pl_eqt'))

  cursor.execute(
      """
        INSERT IGNORE INTO Planets (star_id, planet_name, radius, mass, orbital_period, discovery_facility, discovery_year, equilibrium_temp)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
    """,
      (
          star_id,
          planet_name,
          safe_float(row.get('pl_rade'), max_val=100000.0),
          safe_float(row.get('pl_bmasse'), max_val=1000000.0),
          safe_float(row.get('pl_orbper'), max_val=10000000.0),
          str(row.get('disc_facility'))
          if pd.notna(row.get('disc_facility'))
          else 'Unknown',
          disc_year,
          eqt,
      ),
  )

  if cursor.lastrowid != 0:
    planet_name_to_id[planet_name] = cursor.lastrowid
  else:
    cursor.execute('SELECT planet_id FROM Planets WHERE planet_name = %s', (planet_name,))
    res = cursor.fetchone()
    if res:
      planet_name_to_id[planet_name] = res[0]
      # Planet already existed: backfill supplementary fields
      cursor.execute(
          'UPDATE Planets SET discovery_year = %s, equilibrium_temp = %s WHERE planet_id = %s',
          (disc_year, eqt, res[0]),
      )

conn.commit()
print(f'Processed {len(planet_name_to_id)} unique planets.')


# 4. Populate Habitability_Profile from HWC Dataset
print('Populating Habitability_Profile table from HWC dataset...')
hab_count = 0

for _, row in hwc_df.iterrows():
  p_name = str(row['Name']).strip()
  if p_name in planet_name_to_id:
    p_id = planet_name_to_id[p_name]
    esi = safe_float(row.get('ESI'), min_val=0.0, max_val=1.0)
    hab_flag = True if (esi is not None and esi >= 0.7) else False

    cursor.execute(
        'SELECT habitability_id FROM Habitability_Profile WHERE planet_id = %s',
        (p_id,),
    )
    if cursor.fetchone():
      continue

    cursor.execute(
        """
            INSERT INTO Habitability_Profile (planet_id, earth_similarity_index, habitability_flag, thermal_type)
            VALUES (%s, %s, %s, %s)
        """,
        (
            p_id,
            esi,
            hab_flag,
            str(row.get('Type'))
            if pd.notna(row.get('Type'))
            else 'Meso-planet',
        ),
    )
    hab_count += 1

conn.commit()
print(f'Inserted {hab_count} habitability profiles.')


# 5. Seed Mock Users, Favorites, and Favorite_Entry to exceed 1,000 rows
print('Seeding Users, Favorites, and Favorite_Entry tables...')

for i in range(1, 1201):
  cursor.execute(
      """
        INSERT IGNORE INTO Users (username, email, password)
        VALUES (%s, %s, %s)
    """,
      (f'space_explorer_{i}', f'explorer_{i}@exoquest.com', 'hashed_pass_123'),
  )

conn.commit()
print('Inserted 1,200 users.')

cursor.execute('SELECT user_id FROM Users')
user_ids = [row[0] for row in cursor.fetchall()]

for i in range(1, 1501):
  u_id = user_ids[i % len(user_ids)]
  cursor.execute(
      """
        INSERT INTO Favorites (user_id, title, description)
        VALUES (%s, %s, %s)
    """,
      (
          u_id,
          f'Habitable Candidates List {i}',
          'My top shortlisted exoplanets.',
      ),
  )

conn.commit()
print('Inserted 1,500 favorites lists.')

cursor.execute('SELECT log_id FROM Favorites')
log_ids = [row[0] for row in cursor.fetchall()]

cursor.execute('SELECT planet_id FROM Planets')
planet_ids = [row[0] for row in cursor.fetchall()]

if planet_ids:
  entry_count = 0
  for i in range(1, 3001):
    l_id = log_ids[i % len(log_ids)]
    p_id = planet_ids[i % len(planet_ids)]

    cursor.execute(
        'SELECT entry_id FROM Favorite_Entry WHERE log_id = %s AND planet_id = %s',
        (l_id, p_id),
    )
    if cursor.fetchone():
      continue

    cursor.execute(
        """
            INSERT IGNORE INTO Favorite_Entry (log_id, planet_id, notes)
            VALUES (%s, %s, %s)
        """,
        (l_id, p_id, 'Noted potential biosignatures here.'),
    )
    if cursor.rowcount > 0:
      entry_count += 1

  conn.commit()
  print(f'Inserted {entry_count} favorite entries.')

cursor.close()
conn.close()
print('Database seeding completed successfully!')