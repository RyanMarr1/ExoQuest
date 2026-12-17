# ExoQuest

An interactive exoplanet discovery portal and habitability explorer backed by NASA Exoplanet Archive & PHL datasets, a relational MySQL database, a Flask REST API, and a procedural Three.js 3D planet viewer.

![ExoQuest Discovery Portal](assets/ExoQuest-LandingPage-Image.png)

![Interactive 3D Planet Viewer](assets/Demo.gif)

---

## Features

- **Multi-Parameter Search & Filtering:** Live search across planet and host star names, quick preset pills (*Habitable Zone*, *Rocky*, *< 200 ly Away*, *Year < 30 days*, *Earth-sized*), and customizable numeric ranges for planetary radius, orbital period, stellar/equilibrium temperature, distance, and discovery facility.
- **Habitability & Catalog Analytics:** Computes Earth Similarity Index (ESI) rankings, habitable zone bounds from host star radius and temperature, and real-time catalog aggregation metrics.
- **Mission Logs & User Accounts:** Sign up / sign in (`werkzeug.security` password hashing), create and manage custom Mission Logs, add personal notes, and compare up to 3 planets side by side.
- **Personalized Recommendations:** Suggests worlds via a MySQL stored procedure (`RecommendPlanets`) combining Earth-like candidates and community favorites.
- **Interactive 3D Planet Viewer:** WebGL canvas built with Three.js that procedurally renders planetary surfaces and lighting from radius, habitability status, and equilibrium temperature, with drag/zoom controls and an **Earth Scale Comparison** toggle.

---

## Tech Stack

- **Backend:** Python, Flask, `mysql-connector-python` / `pymysql`, `python-dotenv`
- **Database:** MySQL 8.0+ (local or cloud-hosted)
- **Frontend:** Vanilla JavaScript, HTML5, CSS3, Three.js (WebGL)
- **Data Ingestion:** Pandas (NASA Exoplanet Archive `PSCompPars` & PHL Habitable Worlds Catalog CSVs)

---

## Database & Backend Highlights

- **Normalized Relational Schema:** Separates `Planets`, `Host_Stars`, `Habitability_Profile`, `Users`, `Favorites` (Mission Logs), and `Favorite_Entry` for multi-table joins and clean aggregation.
- **Transactional Integrity:** Adding a planet to a Mission Log executes inside a `SERIALIZABLE` transaction to prevent duplicate entries and enforce a 50-planet-per-log cap.
- **Database-Level Automation & Constraints:**
  - `CHECK` constraints for valid physical ranges and log limits.
  - Triggers (`trg_entry_after_insert`, `trg_entry_after_delete`) that automatically maintain per-log `planet_count` and `habitable_count`.
  - Indexes (`idx_q2_star_type`, `idx_q3_thermal_esi`) tuned for multi-parameter filtering and ESI/distance sorting.
  - `RecommendPlanets` stored procedure for server-side recommendation queries.

---

## Quickstart (Local Setup)

### 1. Prerequisites
- Python 3.9+
- MySQL 8.0+ (local instance or cloud MySQL)

### 2. Install Dependencies
```bash
pip install -r requirements.txt
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your MySQL credentials (`.env` is git-ignored):
```bash
cp .env.example .env   # Windows cmd: copy .env.example .env
```

| Variable | Default | Description |
|---|---|---|
| `DB_HOST` | `localhost` | MySQL host |
| `DB_USER` | `root` | MySQL username |
| `DB_PASSWORD` | *(required)* | MySQL password |
| `DB_NAME` | `exoquest` | Target database name |

### 4. Initialize & Seed the Database
1. Create the database and base tables:
   ```bash
   mysql -u root -p < schema.sql
   ```
2. Load the NASA/PHL datasets:
   ```bash
   python seed_database.py
   ```
3. Apply constraints, indexes, triggers, and stored procedures (safe to re-run):
   ```bash
   python run_sql.py advanced_db.sql
   ```

### 5. Run the Application
```bash
python app.py
```
Or use the launcher scripts (`run.bat` on Windows, `./run.sh` on macOS/Linux). Then open `http://localhost:5000` in your browser.

---

## Project Structure

```text
ExoQuest/
├── app.py               # Flask REST API & application routes
├── schema.sql           # Base database & table definitions
├── seed_database.py     # Parses NASA/PHL CSVs and seeds MySQL tables
├── run_sql.py           # Executes SQL migrations/objects against MySQL
├── advanced_db.sql      # Constraints, indexes, triggers, stored procedure
├── requirements.txt     # Python dependencies
├── run.bat              # Windows quick-launch script
├── run.sh               # Unix quick-launch script
├── .env.example         # Environment variable template
├── LICENSE              # MIT License
├── data/                # NASA Exoplanet Archive & PHL source CSVs
├── static/
│   ├── css/style.css    # Responsive cosmic UI styling
│   └── js/
│       ├── app.js       # Frontend state management & API client
│       └── planet3d.js  # Three.js procedural 3D exoplanet renderer
└── templates/
    └── index.html       # Main discovery portal template
```

---

## License

MIT License — see [LICENSE](LICENSE) for details.
