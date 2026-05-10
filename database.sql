-- =====================================================
-- LA MAISON DE MISERICORDE - Base de données MySQL
-- =====================================================

CREATE DATABASE IF NOT EXISTS misericorde CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE misericorde;

-- =====================================================
-- TABLE : Étudiants (Baptême + Affermissement)
-- =====================================================
CREATE TABLE IF NOT EXISTS etudiants (
    id INT AUTO_INCREMENT PRIMARY KEY,
    mode ENUM('bapteme', 'affermissement') NOT NULL,
    code VARCHAR(10) NOT NULL UNIQUE,
    nom VARCHAR(100) NOT NULL,
    postnom VARCHAR(100) DEFAULT '',
    prenom VARCHAR(100) NOT NULL,
    telephone VARCHAR(30) DEFAULT '',
    etat_civil VARCHAR(50) DEFAULT '',
    profession VARCHAR(100) DEFAULT '',
    adresse TEXT,
    tel_urgence VARCHAR(30) DEFAULT '',
    salle VARCHAR(20) DEFAULT '',
    photo LONGTEXT,
    session_inscription VARCHAR(100) DEFAULT '',
    promos JSON DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- TABLE : Sessions / Leçons (présences + cotes)
-- =====================================================
CREATE TABLE IF NOT EXISTS sessions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    mode ENUM('bapteme', 'affermissement', 'cote') NOT NULL,
    nom VARCHAR(200) NOT NULL,
    ordre INT DEFAULT 0,
    UNIQUE KEY unique_session (mode, nom)
);

-- =====================================================
-- TABLE : Sous-dossiers (pour cotes / TP)
-- =====================================================
CREATE TABLE IF NOT EXISTS sous_dossiers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    session_id INT NOT NULL,
    nom VARCHAR(200) NOT NULL,
    ordre INT DEFAULT 0,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    UNIQUE KEY unique_sous (session_id, nom)
);

-- =====================================================
-- TABLE : Présences
-- =====================================================
CREATE TABLE IF NOT EXISTS presences (
    id INT AUTO_INCREMENT PRIMARY KEY,
    mode ENUM('bapteme', 'affermissement') NOT NULL,
    session_nom VARCHAR(200) NOT NULL,
    code_etudiant VARCHAR(10) NOT NULL,
    date_presence VARCHAR(20) NOT NULL,
    encadrant VARCHAR(100) DEFAULT '',
    promo VARCHAR(100) DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY unique_presence (mode, session_nom, code_etudiant, date_presence)
);

-- =====================================================
-- TABLE : Cotes des TP
-- =====================================================
CREATE TABLE IF NOT EXISTS cotes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    session_nom VARCHAR(200) NOT NULL,
    sous_dossier_nom VARCHAR(200) NOT NULL,
    code_etudiant VARCHAR(10) NOT NULL,
    cote VARCHAR(20) DEFAULT '',
    session_active VARCHAR(100) DEFAULT '',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY unique_cote (session_nom, sous_dossier_nom, code_etudiant)
);

-- =====================================================
-- TABLE : Accusés de réception TP
-- =====================================================
CREATE TABLE IF NOT EXISTS accuses_tp (
    id INT AUTO_INCREMENT PRIMARY KEY,
    session_nom VARCHAR(200) NOT NULL,
    sous_dossier_nom VARCHAR(200) NOT NULL,
    code_etudiant VARCHAR(10) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY unique_accuse (session_nom, sous_dossier_nom, code_etudiant)
);

-- =====================================================
-- TABLE : Sessions d'année / Promos (Affermissement)
-- =====================================================
CREATE TABLE IF NOT EXISTS promos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nom VARCHAR(200) NOT NULL UNIQUE,
    est_active TINYINT(1) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- TABLE : Encadrants
-- =====================================================
CREATE TABLE IF NOT EXISTS encadrants (
    id INT AUTO_INCREMENT PRIMARY KEY,
    prenom VARCHAR(100) NOT NULL UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- TABLE : Configuration (mots de passe, codes d'accès)
-- =====================================================
CREATE TABLE IF NOT EXISTS config (
    cle VARCHAR(100) PRIMARY KEY,
    valeur TEXT NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- =====================================================
-- Valeurs par défaut de configuration
-- =====================================================
INSERT IGNORE INTO config (cle, valeur) VALUES
    ('mdp_admin', '1234'),
    ('code_acces_bapteme', 'bap123'),
    ('code_acces_aff_inscription', 'aff123');

-- =====================================================
-- Session par défaut Baptême
-- =====================================================
INSERT IGNORE INTO sessions (mode, nom, ordre) VALUES ('bapteme', 'BAPTEME 1', 1);
INSERT IGNORE INTO sessions (mode, nom, ordre) VALUES ('affermissement', 'LECON 1', 1);
