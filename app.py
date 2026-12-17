import os
import math
import re
from flask import Flask, render_template, request, jsonify
import mysql.connector
from mysql.connector import pooling
from werkzeug.security import generate_password_hash, check_password_hash
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)

# Database Configuration (matches seed_database.py / GCP Cloud SQL MySQL)
DB_CONFIG = {
    'host': os.environ.get('DB_HOST'),
    'user': os.environ.get('DB_USER'),
    'password': os.environ.get('DB_PASSWORD'),
    'database': os.environ.get('DB_NAME'),
    'raise_on_warnings': False,
    'connect_timeout': 10,
}

if not DB_CONFIG['password']:
    print("Warning: DB_PASSWORD is not set; database calls will fail.")

# Create connection pool
db_pool = None
try:
    db_pool = pooling.MySQLConnectionPool(
        pool_name="exoquest_pool",
        pool_size=5,
        **DB_CONFIG
    )
    print("Database connection pool initialized successfully.")
except Exception as e:
    print(f"Warning: Failed to initialize connection pool: {e}")


def get_db_connection():
    """Helper to acquire a connection from the pool or directly."""
    if db_pool:
        try:
            return db_pool.get_connection()
        except Exception:
            pass
    return mysql.connector.connect(**DB_CONFIG)


@app.route('/')
def index():
    """Serve the ExoQuest main discovery portal interface."""
    return render_template('index.html')


@app.route('/api/stats')
def get_stats():
    """
    Return catalog statistics for the bottom banner in the UI mockup.
    Queries the live MySQL database for planet counts, habitable worlds,
    rocky planets, and host stars.
    """
    try:
        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("SELECT COUNT(*) AS total_planets FROM Planets")
        total_planets = cursor.fetchone()['total_planets']

        cursor.execute("SELECT COUNT(*) AS habitable_planets FROM Habitability_Profile WHERE habitability_flag = 1")
        habitable_planets = cursor.fetchone()['habitable_planets']

        cursor.execute("SELECT COUNT(*) AS rocky_planets FROM Planets WHERE radius IS NOT NULL AND radius <= 1.75")
        rocky_planets = cursor.fetchone()['rocky_planets']

        cursor.execute("SELECT COUNT(*) AS total_stars FROM Host_Stars")
        total_stars = cursor.fetchone()['total_stars']

        cursor.execute("""
            SELECT p.planet_name, s.distance_ly
            FROM Planets p
            JOIN Host_Stars s ON p.star_id = s.star_id
            WHERE s.distance_ly IS NOT NULL AND s.distance_ly > 0
            ORDER BY s.distance_ly ASC, p.planet_name ASC
            LIMIT 1
        """)
        nearest = cursor.fetchone()
        nearest_world = f"{nearest['distance_ly']} ly ({nearest['planet_name']})" if nearest else "—"

        cursor.close()
        conn.close()

        return jsonify({
            'status': 'success',
            'stats': {
                'total_planets': total_planets,
                'habitable_planets': habitable_planets,
                'rocky_planets': rocky_planets,
                'total_stars': total_stars,
                'nearest_world': nearest_world
            }
        })
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/facilities')
def get_facilities():
    """Return distinct discovery facilities for the search dropdown."""
    try:
        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT DISTINCT discovery_facility 
            FROM Planets 
            WHERE discovery_facility IS NOT NULL AND discovery_facility != 'Unknown' AND discovery_facility != ''
            ORDER BY discovery_facility ASC
        """)
        facilities = [r['discovery_facility'] for r in cursor.fetchall()]
        cursor.close()
        conn.close()
        return jsonify({'status': 'success', 'facilities': facilities})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/planets')
def search_planets():
    """
    Main Exoplanet Search and Filtering Endpoint.
    Implements multi-table JOIN across Planets, Host_Stars, and Habitability_Profile.
    Supports:
      - Keyword search on planet name or host star name
      - Habitable zone filter
      - Rocky worlds filter (radius <= 1.75 Earth radii)
      - Earth-sized filter (0.8 <= radius <= 1.25 Earth radii)
      - Orbital period filters (e.g. Year < 30 days)
      - Discovery facility filter
      - Numeric range filters (min/max radius, min/max period, min/max star temp)
      - Sorting by H-Score (Earth Similarity Index), Year/Period, Radius, Name
      - Pagination
    """
    try:
        # Query parameters
        keyword = request.args.get('q', '').strip()
        habitable_only = request.args.get('habitable_only', '').lower() in ['1', 'true', 'yes']
        rocky_only = request.args.get('rocky_only', '').lower() in ['1', 'true', 'yes']
        earth_sized = request.args.get('earth_sized', '').lower() in ['1', 'true', 'yes']
        short_period = request.args.get('short_period', '').lower() in ['1', 'true', 'yes']
        near_only = request.args.get('near_only', '').lower() in ['1', 'true', 'yes']
        facility = request.args.get('facility', '').strip()

        min_radius = request.args.get('min_radius', type=float)
        max_radius = request.args.get('max_radius', type=float)
        min_period = request.args.get('min_period', type=float)
        max_period = request.args.get('max_period', type=float)
        min_temp = request.args.get('min_temp', type=float)
        max_temp = request.args.get('max_temp', type=float)
        min_eq_temp = request.args.get('min_eq_temp', type=float)
        max_eq_temp = request.args.get('max_eq_temp', type=float)
        max_distance = request.args.get('max_distance', type=float)

        sort_by = request.args.get('sort_by', 'h_score')
        page = max(1, request.args.get('page', default=1, type=int))
        limit = min(50, max(1, request.args.get('limit', default=12, type=int)))
        offset = (page - 1) * limit

        # Build dynamic SQL WHERE conditions
        where_clauses = []
        params = []

        if keyword:
            where_clauses.append("(p.planet_name LIKE %s OR s.star_name LIKE %s)")
            kw_param = f"%{keyword}%"
            params.extend([kw_param, kw_param])

        if habitable_only:
            where_clauses.append("(hp.habitability_flag = 1 OR hp.earth_similarity_index >= 0.70)")

        if rocky_only:
            where_clauses.append("(p.radius IS NOT NULL AND p.radius <= 1.75)")

        if earth_sized:
            where_clauses.append("(p.radius IS NOT NULL AND p.radius BETWEEN 0.8 AND 1.25)")

        if short_period:
            where_clauses.append("(p.orbital_period IS NOT NULL AND p.orbital_period < 30)")

        if near_only:
            where_clauses.append("(s.distance_ly IS NOT NULL AND s.distance_ly <= 200)")

        if facility:
            where_clauses.append("p.discovery_facility = %s")
            params.append(facility)

        if min_radius is not None:
            where_clauses.append("p.radius >= %s")
            params.append(min_radius)

        if max_radius is not None:
            where_clauses.append("p.radius <= %s")
            params.append(max_radius)

        if min_period is not None:
            where_clauses.append("p.orbital_period >= %s")
            params.append(min_period)

        if max_period is not None:
            where_clauses.append("p.orbital_period <= %s")
            params.append(max_period)

        if min_temp is not None:
            where_clauses.append("s.stellar_temperature >= %s")
            params.append(min_temp)

        if max_temp is not None:
            where_clauses.append("s.stellar_temperature <= %s")
            params.append(max_temp)

        if min_eq_temp is not None:
            where_clauses.append("p.equilibrium_temp >= %s")
            params.append(min_eq_temp)

        if max_eq_temp is not None:
            where_clauses.append("p.equilibrium_temp <= %s")
            params.append(max_eq_temp)

        if max_distance is not None:
            where_clauses.append("s.distance_ly <= %s")
            params.append(max_distance)

        where_sql = ""
        if where_clauses:
            where_sql = "WHERE " + " AND ".join(where_clauses)

        # Ordering logic
        if sort_by == 'h_score':
            order_sql = "ORDER BY (hp.earth_similarity_index IS NOT NULL) DESC, hp.earth_similarity_index DESC, p.planet_name ASC"
        elif sort_by == 'distance':
            order_sql = "ORDER BY (s.distance_ly IS NOT NULL) DESC, s.distance_ly ASC, p.planet_name ASC"
        elif sort_by == 'year':
            order_sql = "ORDER BY (p.orbital_period IS NOT NULL) DESC, p.orbital_period ASC"
        elif sort_by == 'radius':
            order_sql = "ORDER BY (p.radius IS NOT NULL) DESC, p.radius ASC"
        elif sort_by == 'name':
            order_sql = "ORDER BY p.planet_name ASC"
        else:
            order_sql = "ORDER BY (hp.earth_similarity_index IS NOT NULL) DESC, hp.earth_similarity_index DESC, p.planet_name ASC"

        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)

        # Count total matching rows
        count_query = f"""
            SELECT COUNT(*) AS total
            FROM Planets p
            JOIN Host_Stars s ON p.star_id = s.star_id
            LEFT JOIN Habitability_Profile hp ON p.planet_id = hp.planet_id
            {where_sql}
        """
        cursor.execute(count_query, params)
        total_count = cursor.fetchone()['total']

        # Select paginated results
        select_query = f"""
            SELECT 
                p.planet_id,
                p.star_id,
                p.planet_name,
                p.radius,
                p.mass,
                p.orbital_period,
                p.discovery_facility,
                p.discovery_year AS disc_year,
                p.equilibrium_temp AS eq_temp,
                s.star_name,
                s.distance_ly,
                s.stellar_type,
                s.stellar_radius,
                s.stellar_mass,
                s.stellar_temperature,
                hp.habitability_id,
                hp.earth_similarity_index,
                hp.habitability_flag,
                hp.thermal_type,
                hp.hz_inner_limit,
                hp.hz_outer_limit
            FROM Planets p
            JOIN Host_Stars s ON p.star_id = s.star_id
            LEFT JOIN Habitability_Profile hp ON p.planet_id = hp.planet_id
            {where_sql}
            {order_sql}
            LIMIT %s OFFSET %s
        """
        query_params = list(params) + [limit, offset]
        cursor.execute(select_query, query_params)
        rows = cursor.fetchall()

        cursor.close()
        conn.close()

        planets = []
        for r in rows:
            # Classify planet category for visual presentation
            rad = r.get('radius')
            is_hab = bool(r.get('habitability_flag') or (r.get('earth_similarity_index') and r.get('earth_similarity_index') >= 0.70))
            
            category = "Unknown"
            if rad:
                if rad <= 1.25:
                    category = "Terran (Earth-sized)"
                elif rad <= 2.0:
                    category = "Super-Earth"
                elif rad <= 6.0:
                    category = "Neptunian"
                else:
                    category = "Gas Giant"
            elif r.get('thermal_type'):
                category = r['thermal_type']

            planets.append({
                'planet_id': r['planet_id'],
                'planet_name': r['planet_name'],
                'star_id': r['star_id'],
                'star_name': r['star_name'],
                'radius': r['radius'],
                'mass': r['mass'],
                'orbital_period': r['orbital_period'],
                'discovery_facility': r['discovery_facility'],
                'stellar_type': r['stellar_type'] if r['stellar_type'] else 'Unknown',
                'stellar_temperature': r['stellar_temperature'],
                'stellar_radius': r['stellar_radius'],
                'stellar_mass': r['stellar_mass'],
                'earth_similarity_index': r['earth_similarity_index'],
                'habitability_flag': bool(r['habitability_flag']),
                'thermal_type': r['thermal_type'],
                'is_habitable': is_hab,
                'category': category,
                'distance_ly': r['distance_ly'],
                'disc_year': r['disc_year'],
                'eq_temp': r['eq_temp'],
                'hz_inner_limit': r['hz_inner_limit'],
                'hz_outer_limit': r['hz_outer_limit']
            })

        total_pages = math.ceil(total_count / limit) if limit > 0 else 1

        return jsonify({
            'status': 'success',
            'total': total_count,
            'page': page,
            'limit': limit,
            'total_pages': total_pages,
            'planets': planets
        })

    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/planets/<int:planet_id>')
def get_planet_detail(planet_id):
    """
    Retrieve comprehensive details for a single planet.
    Includes host star specs, habitability metrics, and community bookmark count.
    """
    try:
        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)

        query = """
            SELECT 
                p.planet_id,
                p.star_id,
                p.planet_name,
                p.radius,
                p.mass,
                p.orbital_period,
                p.discovery_facility,
                p.discovery_year AS disc_year,
                p.equilibrium_temp AS eq_temp,
                s.star_name,
                s.distance_ly,
                s.stellar_type,
                s.stellar_radius,
                s.stellar_mass,
                s.stellar_temperature,
                hp.habitability_id,
                hp.earth_similarity_index,
                hp.habitability_flag,
                hp.thermal_type,
                hp.hz_inner_limit,
                hp.hz_outer_limit,
                (SELECT COUNT(*) FROM Favorite_Entry fe WHERE fe.planet_id = p.planet_id) AS bookmark_count
            FROM Planets p
            JOIN Host_Stars s ON p.star_id = s.star_id
            LEFT JOIN Habitability_Profile hp ON p.planet_id = hp.planet_id
            WHERE p.planet_id = %s
        """
        cursor.execute(query, (planet_id,))
        planet = cursor.fetchone()
        cursor.close()
        conn.close()

        if not planet:
            return jsonify({'status': 'error', 'message': 'Planet not found'}), 404

        planet['is_habitable'] = bool(planet.get('habitability_flag') or (planet.get('earth_similarity_index') and planet.get('earth_similarity_index') >= 0.70))

        # Classification
        rad = planet.get('radius')
        if rad:
            if rad <= 1.25:
                planet['category'] = "Terran (Earth-sized)"
            elif rad <= 2.0:
                planet['category'] = "Super-Earth"
            elif rad <= 6.0:
                planet['category'] = "Neptunian"
            else:
                planet['category'] = "Gas Giant"
        else:
            planet['category'] = planet.get('thermal_type', 'Unknown')

        return jsonify({'status': 'success', 'planet': planet})

    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


EMAIL_RE = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')
USERNAME_RE = re.compile(r'^[A-Za-z0-9 _.-]{3,32}$')


@app.route('/api/signup', methods=['POST'])
def signup():
    """Register a new ExoQuest user with a hashed password."""
    data = request.get_json() or {}
    username = (data.get('username') or '').strip()
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''

    if not USERNAME_RE.match(username):
        return jsonify({
            'status': 'error',
            'message': 'Username must be 3–32 characters (letters, numbers, _, ., -).'
        }), 400
    if not EMAIL_RE.match(email) or len(email) > 255:
        return jsonify({'status': 'error', 'message': 'Please enter a valid email address.'}), 400
    if len(password) < 6:
        return jsonify({'status': 'error', 'message': 'Password must be at least 6 characters.'}), 400

    pw_hash = generate_password_hash(password)

    try:
        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)

        cursor.execute(
            "SELECT user_id FROM Users WHERE username = %s OR email = %s",
            (username, email)
        )
        if cursor.fetchone():
            cursor.close()
            conn.close()
            return jsonify({'status': 'error', 'message': 'Username or email is already taken.'}), 409

        cursor.execute(
            "INSERT INTO Users (username, email, password) VALUES (%s, %s, %s)",
            (username, email, pw_hash)
        )
        user_id = cursor.lastrowid
        conn.commit()
        cursor.close()
        conn.close()

        return jsonify({
            'status': 'success',
            'user': {
                'user_id': user_id,
                'username': username,
                'email': email
            }
        }), 201
    except mysql.connector.IntegrityError:
        return jsonify({'status': 'error', 'message': 'Username or email is already taken.'}), 409
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/login', methods=['POST'])
def login():
    """Authenticate an existing user by username/email and password."""
    data = request.get_json() or {}
    identifier = (data.get('username') or '').strip()
    password = data.get('password') or ''

    if not identifier:
        return jsonify({'status': 'error', 'message': 'Please enter your username or email.'}), 400
    if not password:
        return jsonify({'status': 'error', 'message': 'Please enter your password.'}), 400

    try:
        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            "SELECT user_id, username, email, password FROM Users WHERE username = %s OR email = %s",
            (identifier, identifier.lower())
        )
        user = cursor.fetchone()
        cursor.close()
        conn.close()

        if not user:
            return jsonify({'status': 'error', 'message': 'Invalid username/email or password.'}), 401

        stored_pw = user['password'] or ''
        # Support both hashed passwords and the legacy seeded demo accounts (hashed_pass_123)
        if stored_pw == 'hashed_pass_123':
            valid = (password == 'hashed_pass_123')
        else:
            valid = check_password_hash(stored_pw, password)

        if not valid:
            return jsonify({'status': 'error', 'message': 'Invalid username/email or password.'}), 401

        return jsonify({
            'status': 'success',
            'user': {
                'user_id': user['user_id'],
                'username': user['username'],
                'email': user['email']
            }
        })
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/logs', methods=['GET'])
def get_logs():
    user_id = request.args.get('user_id', type=int)
    if not user_id:
        return jsonify({'status': 'error', 'message': 'Please sign in first'}), 400
    try:
        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT log_id, title, description, planet_count, habitable_count
            FROM Favorites
            WHERE user_id = %s
            ORDER BY log_id DESC
        """, (user_id,))
        logs = cursor.fetchall()
        cursor.close()
        conn.close()
        return jsonify({'status': 'success', 'logs': logs})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/logs', methods=['POST'])
def create_log():
    data = request.get_json() or {}
    user_id = data.get('user_id')
    title = (data.get('title') or '').strip()
    description = (data.get('description') or '').strip()
    if not user_id:
        return jsonify({'status': 'error', 'message': 'Please sign in first'}), 400
    if not title:
        return jsonify({'status': 'error', 'message': 'Title is required'}), 400
    try:
        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            INSERT INTO Favorites (user_id, title, description)
            VALUES (%s, %s, %s)
        """, (user_id, title, description))
        log_id = cursor.lastrowid
        conn.commit()
        cursor.close()
        conn.close()
        return jsonify({
            'status': 'success',
            'log': {
                'log_id': log_id,
                'title': title,
                'description': description,
                'planet_count': 0,
                'habitable_count': 0
            }
        }), 201
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/logs/<int:log_id>', methods=['PUT'])
def update_log(log_id):
    data = request.get_json() or {}
    user_id = data.get('user_id')
    title = (data.get('title') or '').strip()
    description = (data.get('description') or '').strip()
    if not user_id:
        return jsonify({'status': 'error', 'message': 'Please sign in first'}), 400
    if not title:
        return jsonify({'status': 'error', 'message': 'Title is required'}), 400
    try:
        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)

        # check ownership first (rowcount is 0 when nothing actually changes)
        cursor.execute("SELECT log_id FROM Favorites WHERE log_id = %s AND user_id = %s", (log_id, user_id))
        if not cursor.fetchone():
            cursor.close()
            conn.close()
            return jsonify({'status': 'error', 'message': 'Mission log not found'}), 404

        cursor.execute("""
            UPDATE Favorites
            SET title = %s, description = %s
            WHERE log_id = %s
        """, (title, description, log_id))
        conn.commit()
        cursor.close()
        conn.close()
        return jsonify({
            'status': 'success',
            'log': {'log_id': log_id, 'title': title, 'description': description}
        })
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/logs/<int:log_id>', methods=['DELETE'])
def delete_log(log_id):
    user_id = request.args.get('user_id', type=int)
    if not user_id:
        return jsonify({'status': 'error', 'message': 'Please sign in first'}), 400
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        # entries are removed by ON DELETE CASCADE
        cursor.execute("DELETE FROM Favorites WHERE log_id = %s AND user_id = %s", (log_id, user_id))
        deleted = cursor.rowcount
        conn.commit()
        cursor.close()
        conn.close()

        if deleted == 0:
            return jsonify({'status': 'error', 'message': 'Mission log not found'}), 404
        return jsonify({'status': 'success'})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/logs/<int:log_id>/entries', methods=['GET'])
def get_log_entries(log_id):
    user_id = request.args.get('user_id', type=int)
    if not user_id:
        return jsonify({'status': 'error', 'message': 'Please sign in first'}), 400
    try:
        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT log_id, title, description, planet_count, habitable_count
            FROM Favorites
            WHERE log_id = %s AND user_id = %s
        """, (log_id, user_id))
        log = cursor.fetchone()
        if not log:
            cursor.close()
            conn.close()
            return jsonify({'status': 'error', 'message': 'Mission log not found'}), 404

        cursor.execute("""
            SELECT fe.entry_id, fe.planet_id, fe.notes, p.planet_name, p.radius, p.orbital_period,
                   p.equilibrium_temp AS eq_temp, s.star_name, s.distance_ly,
                   hp.earth_similarity_index, hp.habitability_flag
            FROM Favorite_Entry fe
            JOIN Planets p ON p.planet_id = fe.planet_id
            JOIN Host_Stars s ON s.star_id = p.star_id
            LEFT JOIN Habitability_Profile hp ON hp.planet_id = p.planet_id
            WHERE fe.log_id = %s
            ORDER BY fe.entry_id DESC
        """, (log_id,))
        entries = cursor.fetchall()
        cursor.close()
        conn.close()

        for entry in entries:
            esi = entry['earth_similarity_index']
            entry['is_habitable'] = bool(entry['habitability_flag'] or (esi and esi >= 0.70))
            del entry['habitability_flag']

        return jsonify({'status': 'success', 'log': log, 'entries': entries})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/logs/<int:log_id>/entries', methods=['POST'])
def add_log_entry(log_id):
    data = request.get_json() or {}
    user_id = data.get('user_id')
    planet_id = data.get('planet_id')
    notes = (data.get('notes') or '').strip() or None
    if not user_id:
        return jsonify({'status': 'error', 'message': 'Please sign in first'}), 400
    if not planet_id:
        return jsonify({'status': 'error', 'message': 'planet_id is required'}), 400

    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        # SERIALIZABLE so the size check below takes shared locks and two concurrent adds can't both pass it
        cursor.execute("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE")
        cursor.execute("START TRANSACTION")

        # advanced query A: ownership + current size of the log
        cursor.execute("""
            SELECT f.log_id, COUNT(fe.entry_id) AS entry_count,
                   SUM(CASE WHEN fe.planet_id = %s THEN 1 ELSE 0 END) AS already_saved
            FROM Users u
            JOIN Favorites f ON f.user_id = u.user_id
            LEFT JOIN Favorite_Entry fe ON fe.log_id = f.log_id
            WHERE f.log_id = %s AND u.user_id = %s
            GROUP BY f.log_id
        """, (planet_id, log_id, user_id))
        row = cursor.fetchone()
        if not row:
            conn.rollback()
            return jsonify({'status': 'error', 'message': 'Mission log not found'}), 404
        if row['already_saved']:
            conn.rollback()
            return jsonify({'status': 'error', 'message': 'Planet already in this log'}), 409
        if row['entry_count'] >= 50:
            conn.rollback()
            return jsonify({'status': 'error', 'message': 'This log is full (50 planets max)'}), 409

        # fires trg_entry_after_insert, which updates the log's counters
        cursor.execute("""
            INSERT INTO Favorite_Entry (log_id, planet_id, notes)
            VALUES (%s, %s, %s)
        """, (log_id, planet_id, notes))
        entry_id = cursor.lastrowid

        # advanced query B: updated log summary
        cursor.execute("""
            SELECT f.log_id, f.title, f.planet_count, f.habitable_count,
                   COUNT(fe.entry_id) AS entries,
                   ROUND(AVG(hp.earth_similarity_index), 3) AS avg_esi,
                   ROUND(AVG(s.distance_ly), 1) AS avg_distance_ly,
                   MIN(s.distance_ly) AS nearest_ly
            FROM Favorites f
            JOIN Favorite_Entry fe ON fe.log_id = f.log_id
            JOIN Planets p ON p.planet_id = fe.planet_id
            JOIN Host_Stars s ON s.star_id = p.star_id
            LEFT JOIN Habitability_Profile hp ON hp.planet_id = p.planet_id
            WHERE f.log_id = %s
            GROUP BY f.log_id, f.title, f.planet_count, f.habitable_count
        """, (log_id,))
        summary = cursor.fetchone()
        conn.commit()
        return jsonify({'status': 'success', 'entry_id': entry_id, 'summary': summary}), 201
    except Exception as e:
        conn.rollback()
        return jsonify({'status': 'error', 'message': str(e)}), 500
    finally:
        cursor.close()
        conn.close()


@app.route('/api/entries/<int:entry_id>', methods=['PUT'])
def update_entry(entry_id):
    data = request.get_json() or {}
    user_id = data.get('user_id')
    notes = (data.get('notes') or '').strip() or None
    if not user_id:
        return jsonify({'status': 'error', 'message': 'Please sign in first'}), 400
    try:
        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)

        # check the entry belongs to one of this user's logs
        cursor.execute("""
            SELECT fe.entry_id
            FROM Favorite_Entry fe
            JOIN Favorites f ON f.log_id = fe.log_id
            WHERE fe.entry_id = %s AND f.user_id = %s
        """, (entry_id, user_id))
        if not cursor.fetchone():
            cursor.close()
            conn.close()
            return jsonify({'status': 'error', 'message': 'Entry not found'}), 404

        cursor.execute("UPDATE Favorite_Entry SET notes = %s WHERE entry_id = %s", (notes, entry_id))
        conn.commit()
        cursor.close()
        conn.close()
        return jsonify({'status': 'success'})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/entries/<int:entry_id>', methods=['DELETE'])
def delete_entry(entry_id):
    user_id = request.args.get('user_id', type=int)
    if not user_id:
        return jsonify({'status': 'error', 'message': 'Please sign in first'}), 400
    try:
        conn = get_db_connection()
        cursor = conn.cursor(dictionary=True)

        # check the entry belongs to one of this user's logs
        cursor.execute("""
            SELECT fe.entry_id, fe.log_id
            FROM Favorite_Entry fe
            JOIN Favorites f ON f.log_id = fe.log_id
            WHERE fe.entry_id = %s AND f.user_id = %s
        """, (entry_id, user_id))
        row = cursor.fetchone()
        if not row:
            cursor.close()
            conn.close()
            return jsonify({'status': 'error', 'message': 'Entry not found'}), 404

        # fires trg_entry_after_delete, which updates the log's counters
        cursor.execute("DELETE FROM Favorite_Entry WHERE entry_id = %s", (entry_id,))
        conn.commit()
        cursor.close()
        conn.close()
        return jsonify({'status': 'success', 'log_id': row['log_id']})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/recommendations')
def get_recommendations():
    user_id = request.args.get('user_id', type=int)
    if not user_id:
        return jsonify({'status': 'error', 'message': 'Please sign in first'}), 400
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        # stored procedure RecommendPlanets (see advanced_db.sql)
        cursor.callproc('RecommendPlanets', (user_id,))
        rows = []
        for result in cursor.stored_results():
            cols = result.column_names
            rows = [dict(zip(cols, r)) for r in result.fetchall()]
        cursor.close()
        conn.close()
        return jsonify({'status': 'success', 'planets': rows})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/health')
def health_check():
    """Verify backend and database connectivity."""
    db_connected = False
    error_msg = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT 1")
        cursor.fetchone()
        cursor.close()
        conn.close()
        db_connected = True
    except Exception as e:
        error_msg = str(e)

    return jsonify({
        'status': 'healthy' if db_connected else 'degraded',
        'database_connected': db_connected,
        'error': error_msg
    })


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    print(f"Starting ExoQuest server on http://localhost:{port}")
    app.run(host='0.0.0.0', port=port, debug=True)
