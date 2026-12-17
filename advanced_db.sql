-- ExoQuest - Advanced database objects
-- Run by hand (re-runnable):  mysql -h <DB_HOST> -u root -p exoquest < advanced_db.sql
-- Contains: new columns, data cleanup, CHECK constraints, query indexes,
--           triggers on Favorite_Entry, stored procedure RecommendPlanets,
--           and (as a reference block) the add-planet transaction run by app.py.

SET SQL_SAFE_UPDATES = 0;

-- 1. Trigger-maintained counters on Mission Logs (Favorites)
SET @has = (SELECT COUNT(*) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Favorites' AND COLUMN_NAME = 'planet_count');
SET @sql = IF(@has = 0, 'ALTER TABLE Favorites ADD COLUMN planet_count INT NOT NULL DEFAULT 0', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has = (SELECT COUNT(*) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Favorites' AND COLUMN_NAME = 'habitable_count');
SET @sql = IF(@has = 0, 'ALTER TABLE Favorites ADD COLUMN habitable_count INT NOT NULL DEFAULT 0', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. Habitable zone limits (AU) from host star luminosity: L = R^2 * (T/5772)^4
UPDATE Habitability_Profile hp
JOIN Planets p ON p.planet_id = hp.planet_id
JOIN Host_Stars s ON s.star_id = p.star_id
SET hp.hz_inner_limit = ROUND(SQRT(POW(s.stellar_radius, 2) * POW(s.stellar_temperature / 5772, 4) / 1.1), 4),
    hp.hz_outer_limit = ROUND(SQRT(POW(s.stellar_radius, 2) * POW(s.stellar_temperature / 5772, 4) / 0.53), 4)
WHERE s.stellar_radius > 0 AND s.stellar_temperature > 0;

-- 3. Clean rows that would violate the new CHECK constraints
UPDATE Planets SET radius = NULL WHERE radius <= 0;
UPDATE Planets SET mass = NULL WHERE mass <= 0;
UPDATE Planets SET orbital_period = NULL WHERE orbital_period <= 0;
UPDATE Planets SET discovery_year = NULL WHERE discovery_year NOT BETWEEN 1989 AND 2100;
UPDATE Habitability_Profile SET earth_similarity_index = NULL
WHERE earth_similarity_index < 0 OR earth_similarity_index > 1;
UPDATE Habitability_Profile SET hz_inner_limit = NULL, hz_outer_limit = NULL
WHERE hz_inner_limit >= hz_outer_limit;
UPDATE Favorites SET title = 'Untitled Log' WHERE CHAR_LENGTH(TRIM(title)) = 0;

-- 4. Backfill counters so they match existing entries (trigger keeps them in sync afterwards)
UPDATE Favorites f
SET f.planet_count = (SELECT COUNT(*) FROM Favorite_Entry fe WHERE fe.log_id = f.log_id),
    f.habitable_count = (SELECT COUNT(*) FROM Favorite_Entry fe
                         JOIN Habitability_Profile hp ON hp.planet_id = fe.planet_id
                         WHERE fe.log_id = f.log_id AND hp.earth_similarity_index >= 0.70);

-- 5. CHECK constraints (attribute-level and tuple-level), added only if missing
SET @has = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
            WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'chk_planet_radius');
SET @sql = IF(@has = 0, 'ALTER TABLE Planets ADD CONSTRAINT chk_planet_radius CHECK (radius > 0)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
            WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'chk_planet_mass');
SET @sql = IF(@has = 0, 'ALTER TABLE Planets ADD CONSTRAINT chk_planet_mass CHECK (mass > 0)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
            WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'chk_planet_period');
SET @sql = IF(@has = 0, 'ALTER TABLE Planets ADD CONSTRAINT chk_planet_period CHECK (orbital_period > 0)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
            WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'chk_planet_year');
SET @sql = IF(@has = 0, 'ALTER TABLE Planets ADD CONSTRAINT chk_planet_year CHECK (discovery_year BETWEEN 1989 AND 2100)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
            WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'chk_hp_esi');
SET @sql = IF(@has = 0, 'ALTER TABLE Habitability_Profile ADD CONSTRAINT chk_hp_esi CHECK (earth_similarity_index BETWEEN 0 AND 1)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- tuple-level: the inner edge of the habitable zone must be closer than the outer edge
SET @has = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
            WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'chk_hp_zone');
SET @sql = IF(@has = 0, 'ALTER TABLE Habitability_Profile ADD CONSTRAINT chk_hp_zone CHECK (hz_inner_limit < hz_outer_limit)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
            WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'chk_log_title');
SET @sql = IF(@has = 0, 'ALTER TABLE Favorites ADD CONSTRAINT chk_log_title CHECK (CHAR_LENGTH(TRIM(title)) > 0)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- tuple-level: a log can't have more Earth-like planets than planets
SET @has = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
            WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'chk_log_counts');
SET @sql = IF(@has = 0, 'ALTER TABLE Favorites ADD CONSTRAINT chk_log_counts CHECK (habitable_count >= 0 AND habitable_count <= planet_count)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 6. Query performance indexes, added only if missing
SET @has = (SELECT COUNT(*) FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Host_Stars' AND INDEX_NAME = 'idx_q2_star_type');
SET @sql = IF(@has = 0, 'CREATE INDEX idx_q2_star_type ON Host_Stars(stellar_type)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has = (SELECT COUNT(*) FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Habitability_Profile' AND INDEX_NAME = 'idx_q3_thermal_esi');
SET @sql = IF(@has = 0, 'CREATE INDEX idx_q3_thermal_esi ON Habitability_Profile(thermal_type, earth_similarity_index)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 7. Triggers: keep each Mission Log's planet_count / habitable_count up to date.
--    Fired when a user adds a planet to a log (POST /api/logs/<id>/entries) or removes one (DELETE /api/entries/<id>).
DROP TRIGGER IF EXISTS trg_entry_after_insert;
DROP TRIGGER IF EXISTS trg_entry_after_delete;

DELIMITER //
CREATE TRIGGER trg_entry_after_insert
AFTER INSERT ON Favorite_Entry
FOR EACH ROW
BEGIN
    DECLARE v_esi FLOAT;
    SET v_esi = (SELECT earth_similarity_index FROM Habitability_Profile WHERE planet_id = NEW.planet_id);
    IF v_esi IS NOT NULL AND v_esi >= 0.70 THEN
        UPDATE Favorites
        SET planet_count = planet_count + 1, habitable_count = habitable_count + 1
        WHERE log_id = NEW.log_id;
    ELSE
        UPDATE Favorites SET planet_count = planet_count + 1 WHERE log_id = NEW.log_id;
    END IF;
END //

CREATE TRIGGER trg_entry_after_delete
AFTER DELETE ON Favorite_Entry
FOR EACH ROW
BEGIN
    DECLARE v_esi FLOAT;
    SET v_esi = (SELECT earth_similarity_index FROM Habitability_Profile WHERE planet_id = OLD.planet_id);
    IF v_esi IS NOT NULL AND v_esi >= 0.70 THEN
        UPDATE Favorites
        SET planet_count = planet_count - 1, habitable_count = habitable_count - 1
        WHERE log_id = OLD.log_id;
    ELSE
        UPDATE Favorites SET planet_count = planet_count - 1 WHERE log_id = OLD.log_id;
    END IF;
END //
DELIMITER ;

-- 8. Stored procedure: "Recommended for you" on the Mission Log page (GET /api/recommendations)
DROP PROCEDURE IF EXISTS RecommendPlanets;

DELIMITER //
CREATE PROCEDURE RecommendPlanets(IN p_user_id INT)
BEGIN
    DECLARE saved_count INT DEFAULT 0;
    DECLARE avg_radius DOUBLE DEFAULT NULL;
    DECLARE avg_period DOUBLE DEFAULT NULL;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET saved_count = 0;

    -- Advanced query 1: profile of this user's saved planets (multi-table JOIN + GROUP BY)
    SELECT COUNT(DISTINCT fe.planet_id), AVG(p.radius), AVG(p.orbital_period)
      INTO saved_count, avg_radius, avg_period
    FROM Users u
    JOIN Favorites f ON f.user_id = u.user_id
    JOIN Favorite_Entry fe ON fe.log_id = f.log_id
    JOIN Planets p ON p.planet_id = fe.planet_id
    WHERE u.user_id = p_user_id
    GROUP BY u.user_id;

    IF saved_count = 0 THEN
        -- Query 2a: UNION of Earth-like planets and community favourites
        (SELECT p.planet_id, p.planet_name, s.star_name, p.radius, p.orbital_period,
                s.distance_ly, hp.earth_similarity_index, 'Earth-like world (ESI >= 0.70)' AS reason
         FROM Planets p
         JOIN Host_Stars s ON s.star_id = p.star_id
         JOIN Habitability_Profile hp ON hp.planet_id = p.planet_id
         WHERE hp.earth_similarity_index >= 0.70)
        UNION
        (SELECT p.planet_id, p.planet_name, s.star_name, p.radius, p.orbital_period,
                s.distance_ly, hp.earth_similarity_index, 'Popular with other explorers' AS reason
         FROM Planets p
         JOIN Host_Stars s ON s.star_id = p.star_id
         LEFT JOIN Habitability_Profile hp ON hp.planet_id = p.planet_id
         WHERE (hp.earth_similarity_index IS NULL OR hp.earth_similarity_index < 0.70)
           AND p.planet_id IN (SELECT fe.planet_id
                               FROM Favorite_Entry fe
                               JOIN Favorites f ON f.log_id = fe.log_id
                               GROUP BY fe.planet_id
                               HAVING COUNT(DISTINCT f.user_id) >= 2))
        ORDER BY earth_similarity_index DESC, planet_name ASC
        LIMIT 8;
    ELSE
        -- Advanced query 2b: unsaved planets closest in size to the user's saved ones
        SELECT p.planet_id, p.planet_name, s.star_name, p.radius, p.orbital_period,
               s.distance_ly, hp.earth_similarity_index, 'Similar to planets in your logs' AS reason
        FROM Planets p
        JOIN Host_Stars s ON s.star_id = p.star_id
        LEFT JOIN Habitability_Profile hp ON hp.planet_id = p.planet_id
        LEFT JOIN Favorite_Entry pop ON pop.planet_id = p.planet_id
        WHERE p.radius IS NOT NULL
          AND p.planet_id NOT IN (SELECT fe.planet_id
                                  FROM Favorite_Entry fe
                                  JOIN Favorites f ON f.log_id = fe.log_id
                                  WHERE f.user_id = p_user_id AND fe.planet_id IS NOT NULL)
        GROUP BY p.planet_id, p.planet_name, s.star_name, p.radius, p.orbital_period,
                 s.distance_ly, hp.earth_similarity_index
        ORDER BY ABS(p.radius - COALESCE(avg_radius, 1.0)) ASC, COUNT(pop.entry_id) DESC, p.planet_name ASC
        LIMIT 8;
    END IF;
END //
DELIMITER ;

/* 9. TRANSACTION (reference copy; executed by app.py route add_log_entry, POST /api/logs/<log_id>/entries)
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
START TRANSACTION;
-- Advanced query A: ownership + current size of the log (multi-table JOIN + GROUP BY)
SELECT f.log_id, COUNT(fe.entry_id) AS entry_count,
       SUM(CASE WHEN fe.planet_id = @planet_id THEN 1 ELSE 0 END) AS already_saved
FROM Users u
JOIN Favorites f ON f.user_id = u.user_id
LEFT JOIN Favorite_Entry fe ON fe.log_id = f.log_id
WHERE f.log_id = @log_id AND u.user_id = @user_id
GROUP BY f.log_id;
-- app: no row -> ROLLBACK (404); already_saved > 0 -> ROLLBACK (409); entry_count >= 50 -> ROLLBACK (409)
INSERT INTO Favorite_Entry (log_id, planet_id, notes) VALUES (@log_id, @planet_id, @notes);  -- fires trg_entry_after_insert
-- Advanced query B: updated log summary (multi-table JOIN + GROUP BY aggregates)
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
WHERE f.log_id = @log_id
GROUP BY f.log_id, f.title, f.planet_count, f.habitable_count;
COMMIT;
*/

-- 10. Auth support on Users (password hash length + unique username/email)
ALTER TABLE Users MODIFY COLUMN password VARCHAR(255) NOT NULL;

SET @has = (SELECT COUNT(*) FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Users' AND INDEX_NAME = 'uq_users_username');
SET @sql = IF(@has = 0, 'CREATE UNIQUE INDEX uq_users_username ON Users(username)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has = (SELECT COUNT(*) FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Users' AND INDEX_NAME = 'uq_users_email');
SET @sql = IF(@has = 0, 'CREATE UNIQUE INDEX uq_users_email ON Users(email)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;