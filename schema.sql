CREATE DATABASE IF NOT EXISTS exoquest;
USE exoquest;

-- 1. Users Table
CREATE TABLE IF NOT EXISTS Users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL
);

-- 2. Host_Stars Table
CREATE TABLE IF NOT EXISTS Host_Stars (
    star_id INT AUTO_INCREMENT PRIMARY KEY,
    star_name VARCHAR(100) NOT NULL,
    stellar_type VARCHAR(50),
    stellar_radius FLOAT,
    stellar_mass FLOAT,
    stellar_temperature FLOAT
);

-- 3. Planets Table
CREATE TABLE IF NOT EXISTS Planets (
    planet_id INT AUTO_INCREMENT PRIMARY KEY,
    star_id INT NOT NULL,
    planet_name VARCHAR(100) NOT NULL UNIQUE,
    radius FLOAT,
    mass FLOAT,
    orbital_period FLOAT,
    discovery_facility VARCHAR(100),
    FOREIGN KEY (star_id) REFERENCES Host_Stars(star_id) ON DELETE CASCADE
);

-- 4. Habitability_Profile Table (1-to-0..1 with Planets)
CREATE TABLE IF NOT EXISTS Habitability_Profile (
    habitability_id INT AUTO_INCREMENT PRIMARY KEY,
    planet_id INT NOT NULL UNIQUE,
    earth_similarity_index FLOAT,
    habitability_flag BOOLEAN,
    thermal_type VARCHAR(50),
    hz_inner_limit FLOAT,
    hz_outer_limit FLOAT,
    FOREIGN KEY (planet_id) REFERENCES Planets(planet_id) ON DELETE CASCADE
);

-- 5. Favorites Table
CREATE TABLE IF NOT EXISTS Favorites (
    log_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    title VARCHAR(100) NOT NULL,
    description VARCHAR(500),
    FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE
);

-- 6. Favorite_Entry Junction Table
CREATE TABLE IF NOT EXISTS Favorite_Entry (
    entry_id INT AUTO_INCREMENT PRIMARY KEY,
    log_id INT NOT NULL,
    planet_id INT NOT NULL,
    notes VARCHAR(500),
    UNIQUE (log_id, planet_id),
    FOREIGN KEY (log_id) REFERENCES Favorites(log_id) ON DELETE CASCADE,
    FOREIGN KEY (planet_id) REFERENCES Planets(planet_id) ON DELETE CASCADE
);
