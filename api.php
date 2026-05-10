<?php
// =====================================================
// LA MAISON DE MISERICORDE - API Backend PHP
// =====================================================

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// ─────────────────────────────────────────────
// CONFIGURATION BASE DE DONNÉES
// ─────────────────────────────────────────────
define('DB_HOST', 'sql213.infinityfree.com');
define('DB_NAME', 'if0_41876952_misericode');
define('DB_USER', 'if0_41876952');       // ← Changer selon votre config
define('DB_PASS', 'hwTE6qEoaYWqjNP');           // ← Changer selon votre config
define('DB_CHARSET', 'utf8mb4');

function getDB(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        $dsn = "mysql:host=" . DB_HOST . ";dbname=" . DB_NAME . ";charset=" . DB_CHARSET;
        $options = [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ];
        $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
    }
    return $pdo;
}

function sendJSON($data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit();
}

function sendError(string $msg, int $code = 400): void {
    sendJSON(['error' => $msg], $code);
}

function getBody(): array {
    $raw = file_get_contents('php://input');
    return $raw ? (json_decode($raw, true) ?? []) : [];
}

// ─────────────────────────────────────────────
// ROUTEUR
// ─────────────────────────────────────────────
$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];

try {
    switch ($action) {

        // ══════════════════════════════════════
        // CONFIG (mots de passe, codes d'accès)
        // ══════════════════════════════════════
        case 'getConfig':
            // Retourne toute la config (sauf si on demande une clé spécifique)
            $db = getDB();
            $key = $_GET['key'] ?? null;
            if ($key) {
                $stmt = $db->prepare("SELECT valeur FROM config WHERE cle = ?");
                $stmt->execute([$key]);
                $row = $stmt->fetch();
                sendJSON(['valeur' => $row ? $row['valeur'] : null]);
            }
            $stmt = $db->query("SELECT cle, valeur FROM config");
            $rows = $stmt->fetchAll();
            $result = [];
            foreach ($rows as $r) $result[$r['cle']] = $r['valeur'];
            sendJSON($result);

        case 'setConfig':
            $db = getDB();
            $body = getBody();
            if (empty($body['key']) || !isset($body['value'])) sendError('Paramètres manquants');
            $stmt = $db->prepare("INSERT INTO config (cle, valeur) VALUES (?, ?) ON DUPLICATE KEY UPDATE valeur = ?");
            $stmt->execute([$body['key'], $body['value'], $body['value']]);
            sendJSON(['ok' => true]);

        // ══════════════════════════════════════
        // ENCADRANTS
        // ══════════════════════════════════════
        case 'getEncadrants':
            $db = getDB();
            $stmt = $db->query("SELECT prenom FROM encadrants ORDER BY prenom");
            $rows = $stmt->fetchAll(PDO::FETCH_COLUMN);
            sendJSON($rows);

        case 'addEncadrant':
            $db = getDB();
            $body = getBody();
            if (empty($body['prenom'])) sendError('Prénom manquant');
            $stmt = $db->prepare("INSERT IGNORE INTO encadrants (prenom) VALUES (?)");
            $stmt->execute([strtolower(trim($body['prenom']))]);
            sendJSON(['ok' => true]);

        // ══════════════════════════════════════
        // PROMOS (sessions d'année affermissement)
        // ══════════════════════════════════════
        case 'getPromos':
            $db = getDB();
            $stmt = $db->query("SELECT nom, est_active FROM promos ORDER BY id");
            $rows = $stmt->fetchAll();
            sendJSON($rows);

        case 'addPromo':
            $db = getDB();
            $body = getBody();
            if (empty($body['nom'])) sendError('Nom manquant');
            $stmt = $db->prepare("INSERT IGNORE INTO promos (nom) VALUES (?)");
            $stmt->execute([trim($body['nom'])]);
            sendJSON(['ok' => true]);

        case 'deletePromo':
            $db = getDB();
            $body = getBody();
            if (empty($body['nom'])) sendError('Nom manquant');
            $stmt = $db->prepare("DELETE FROM promos WHERE nom = ?");
            $stmt->execute([$body['nom']]);
            sendJSON(['ok' => true]);

        case 'setActivePromo':
            $db = getDB();
            $body = getBody();
            if (empty($body['nom'])) sendError('Nom manquant');
            $db->exec("UPDATE promos SET est_active = 0");
            $stmt = $db->prepare("UPDATE promos SET est_active = 1 WHERE nom = ?");
            $stmt->execute([$body['nom']]);
            sendJSON(['ok' => true]);

        case 'getActivePromo':
            $db = getDB();
            $stmt = $db->query("SELECT nom FROM promos WHERE est_active = 1 LIMIT 1");
            $row = $stmt->fetch();
            sendJSON(['nom' => $row ? $row['nom'] : '']);

        // ══════════════════════════════════════
        // SESSIONS (leçons / dossiers)
        // ══════════════════════════════════════
        case 'getSessions':
            $db = getDB();
            $mode = $_GET['mode'] ?? 'affermissement';
            if ($mode === 'cote') {
                // Retourne sessions avec sous-dossiers
                $stmt = $db->prepare("SELECT s.id, s.nom FROM sessions s WHERE s.mode = 'cote' ORDER BY s.ordre, s.id");
                $stmt->execute();
                $sessions = $stmt->fetchAll();
                foreach ($sessions as &$sess) {
                    $stmt2 = $db->prepare("SELECT nom FROM sous_dossiers WHERE session_id = ? ORDER BY ordre, id");
                    $stmt2->execute([$sess['id']]);
                    $sess['sous'] = $stmt2->fetchAll(PDO::FETCH_COLUMN);
                    unset($sess['id']);
                }
                sendJSON($sessions);
            } else {
                $stmt = $db->prepare("SELECT nom FROM sessions WHERE mode = ? ORDER BY ordre, id");
                $stmt->execute([$mode]);
                sendJSON($stmt->fetchAll(PDO::FETCH_COLUMN));
            }

        case 'addSession':
            $db = getDB();
            $body = getBody();
            if (empty($body['nom']) || empty($body['mode'])) sendError('Paramètres manquants');
            $stmt = $db->prepare("SELECT MAX(ordre) as max_ordre FROM sessions WHERE mode = ?");
            $stmt->execute([$body['mode']]);
            $row = $stmt->fetch();
            $ordre = ($row['max_ordre'] ?? 0) + 1;
            $stmt = $db->prepare("INSERT IGNORE INTO sessions (mode, nom, ordre) VALUES (?, ?, ?)");
            $stmt->execute([$body['mode'], trim($body['nom']), $ordre]);
            sendJSON(['ok' => true]);

        case 'deleteSession':
            $db = getDB();
            $body = getBody();
            if (empty($body['nom']) || empty($body['mode'])) sendError('Paramètres manquants');
            $stmt = $db->prepare("DELETE FROM sessions WHERE mode = ? AND nom = ?");
            $stmt->execute([$body['mode'], $body['nom']]);
            // Supprimer les présences liées
            if ($body['mode'] !== 'cote') {
                $stmt2 = $db->prepare("DELETE FROM presences WHERE mode = ? AND session_nom = ?");
                $stmt2->execute([$body['mode'], $body['nom']]);
            }
            sendJSON(['ok' => true]);

        case 'addSousDossier':
            $db = getDB();
            $body = getBody();
            if (empty($body['session_nom']) || empty($body['sous_nom'])) sendError('Paramètres manquants');
            $stmt = $db->prepare("SELECT id FROM sessions WHERE mode = 'cote' AND nom = ?");
            $stmt->execute([$body['session_nom']]);
            $sess = $stmt->fetch();
            if (!$sess) sendError('Session introuvable');
            $stmt2 = $db->prepare("SELECT MAX(ordre) as max_ordre FROM sous_dossiers WHERE session_id = ?");
            $stmt2->execute([$sess['id']]);
            $row2 = $stmt2->fetch();
            $ordre = ($row2['max_ordre'] ?? 0) + 1;
            $stmt3 = $db->prepare("INSERT IGNORE INTO sous_dossiers (session_id, nom, ordre) VALUES (?, ?, ?)");
            $stmt3->execute([$sess['id'], trim($body['sous_nom']), $ordre]);
            sendJSON(['ok' => true]);

        case 'deleteSousDossier':
            $db = getDB();
            $body = getBody();
            if (empty($body['session_nom']) || empty($body['sous_nom'])) sendError('Paramètres manquants');
            $stmt = $db->prepare("SELECT id FROM sessions WHERE mode = 'cote' AND nom = ?");
            $stmt->execute([$body['session_nom']]);
            $sess = $stmt->fetch();
            if ($sess) {
                $stmt2 = $db->prepare("DELETE FROM sous_dossiers WHERE session_id = ? AND nom = ?");
                $stmt2->execute([$sess['id'], $body['sous_nom']]);
            }
            // Supprimer cotes et accusés liés
            $stmt3 = $db->prepare("DELETE FROM cotes WHERE session_nom = ? AND sous_dossier_nom = ?");
            $stmt3->execute([$body['session_nom'], $body['sous_nom']]);
            $stmt4 = $db->prepare("DELETE FROM accuses_tp WHERE session_nom = ? AND sous_dossier_nom = ?");
            $stmt4->execute([$body['session_nom'], $body['sous_nom']]);
            sendJSON(['ok' => true]);

        case 'deleteDossierCote':
            $db = getDB();
            $body = getBody();
            if (empty($body['session_nom'])) sendError('Paramètre manquant');
            $stmt = $db->prepare("DELETE FROM sessions WHERE mode = 'cote' AND nom = ?");
            $stmt->execute([$body['session_nom']]);
            $stmt2 = $db->prepare("DELETE FROM cotes WHERE session_nom = ?");
            $stmt2->execute([$body['session_nom']]);
            $stmt3 = $db->prepare("DELETE FROM accuses_tp WHERE session_nom = ?");
            $stmt3->execute([$body['session_nom']]);
            sendJSON(['ok' => true]);

        // ══════════════════════════════════════
        // ÉTUDIANTS
        // ══════════════════════════════════════
        case 'getEtudiants':
            $db = getDB();
            $mode = $_GET['mode'] ?? 'affermissement';
            $stmt = $db->prepare("SELECT * FROM etudiants WHERE mode = ? ORDER BY nom, prenom");
            $stmt->execute([$mode]);
            $rows = $stmt->fetchAll();
            foreach ($rows as &$row) {
                $row['promos'] = $row['promos'] ? json_decode($row['promos'], true) : [];
            }
            sendJSON($rows);

        case 'addEtudiant':
            $db = getDB();
            $body = getBody();
            if (empty($body['mode']) || empty($body['nom']) || empty($body['prenom']) || empty($body['code'])) {
                sendError('Champs obligatoires manquants');
            }
            $promos = isset($body['promos']) ? json_encode($body['promos']) : null;
            $stmt = $db->prepare("
                INSERT INTO etudiants 
                (mode, code, nom, postnom, prenom, telephone, etat_civil, profession, adresse, tel_urgence, salle, photo, session_inscription, promos)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ");
            $stmt->execute([
                $body['mode'],
                $body['code'],
                $body['nom'],
                $body['postnom'] ?? '',
                $body['prenom'],
                $body['telephone'] ?? '',
                $body['etat_civil'] ?? '',
                $body['profession'] ?? '',
                $body['adresse'] ?? '',
                $body['tel_urgence'] ?? '',
                $body['salle'] ?? '',
                $body['photo'] ?? '',
                $body['session_inscription'] ?? '',
                $promos
            ]);
            sendJSON(['ok' => true]);

        case 'updateEtudiant':
            $db = getDB();
            $body = getBody();
            if (empty($body['code'])) sendError('Code manquant');
            $stmt = $db->prepare("
                UPDATE etudiants SET nom=?, prenom=?, telephone=?, etat_civil=?, profession=?, session_inscription=?, promos=?
                WHERE code=?
            ");
            $stmt->execute([
                $body['nom'] ?? '',
                $body['prenom'] ?? '',
                $body['telephone'] ?? '',
                $body['etat_civil'] ?? '',
                $body['profession'] ?? '',
                $body['session_inscription'] ?? '',
                isset($body['promos']) ? json_encode($body['promos']) : null,
                $body['code']
            ]);
            sendJSON(['ok' => true]);

        case 'deleteEtudiant':
            $db = getDB();
            $body = getBody();
            if (empty($body['code'])) sendError('Code manquant');
            $stmt = $db->prepare("DELETE FROM etudiants WHERE code = ?");
            $stmt->execute([$body['code']]);
            // Supprimer ses présences
            $stmt2 = $db->prepare("DELETE FROM presences WHERE code_etudiant = ?");
            $stmt2->execute([$body['code']]);
            sendJSON(['ok' => true]);

        case 'deleteAllEtudiants':
            $db = getDB();
            $body = getBody();
            if (empty($body['mode'])) sendError('Mode manquant');
            $stmt = $db->prepare("DELETE FROM etudiants WHERE mode = ?");
            $stmt->execute([$body['mode']]);
            $stmt2 = $db->prepare("DELETE FROM presences WHERE mode = ?");
            $stmt2->execute([$body['mode']]);
            sendJSON(['ok' => true]);

        // ══════════════════════════════════════
        // PRÉSENCES
        // ══════════════════════════════════════
        case 'getPresences':
            $db = getDB();
            $mode = $_GET['mode'] ?? 'affermissement';
            $stmt = $db->prepare("SELECT session_nom, code_etudiant, date_presence, encadrant, promo FROM presences WHERE mode = ?");
            $stmt->execute([$mode]);
            $rows = $stmt->fetchAll();
            // Formater en objet { session_nom: [{code, date, encadrant, promo}] }
            $result = [];
            foreach ($rows as $row) {
                $s = $row['session_nom'];
                if (!isset($result[$s])) $result[$s] = [];
                $result[$s][] = [
                    'code'      => $row['code_etudiant'],
                    'date'      => $row['date_presence'],
                    'encadrant' => $row['encadrant'],
                    'promo'     => $row['promo']
                ];
            }
            sendJSON($result);

        case 'addPresence':
            $db = getDB();
            $body = getBody();
            if (empty($body['mode']) || empty($body['session_nom']) || empty($body['code']) || empty($body['date'])) {
                sendError('Paramètres manquants');
            }
            $stmt = $db->prepare("
                INSERT IGNORE INTO presences (mode, session_nom, code_etudiant, date_presence, encadrant, promo)
                VALUES (?, ?, ?, ?, ?, ?)
            ");
            $stmt->execute([
                $body['mode'],
                $body['session_nom'],
                $body['code'],
                $body['date'],
                $body['encadrant'] ?? '',
                $body['promo'] ?? ''
            ]);
            sendJSON(['ok' => true]);

        // ══════════════════════════════════════
        // COTES
        // ══════════════════════════════════════
        case 'getCotes':
            $db = getDB();
            $stmt = $db->query("SELECT session_nom, sous_dossier_nom, code_etudiant, cote, session_active FROM cotes");
            $rows = $stmt->fetchAll();
            // Formater en objet { session_nom: { sous_dossier: [{code, cote, session}] } }
            $result = [];
            foreach ($rows as $row) {
                $s  = $row['session_nom'];
                $sd = $row['sous_dossier_nom'];
                if (!isset($result[$s])) $result[$s] = [];
                if (!isset($result[$s][$sd])) $result[$s][$sd] = [];
                $result[$s][$sd][] = [
                    'code'    => $row['code_etudiant'],
                    'cote'    => $row['cote'],
                    'session' => $row['session_active']
                ];
            }
            sendJSON($result);

        case 'saveCote':
            $db = getDB();
            $body = getBody();
            if (empty($body['session_nom']) || empty($body['sous_dossier_nom']) || empty($body['code'])) {
                sendError('Paramètres manquants');
            }
            $stmt = $db->prepare("
                INSERT INTO cotes (session_nom, sous_dossier_nom, code_etudiant, cote, session_active)
                VALUES (?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE cote = VALUES(cote), session_active = VALUES(session_active)
            ");
            $stmt->execute([
                $body['session_nom'],
                $body['sous_dossier_nom'],
                $body['code'],
                $body['cote'] ?? '',
                $body['session_active'] ?? ''
            ]);
            sendJSON(['ok' => true]);

        // ══════════════════════════════════════
        // ACCUSÉS TP
        // ══════════════════════════════════════
        case 'getAccuses':
            $db = getDB();
            $stmt = $db->query("SELECT session_nom, sous_dossier_nom, code_etudiant FROM accuses_tp");
            $rows = $stmt->fetchAll();
            // Formater en { session: { sous: [codes] } }
            $result = [];
            foreach ($rows as $row) {
                $s  = $row['session_nom'];
                $sd = $row['sous_dossier_nom'];
                if (!isset($result[$s])) $result[$s] = [];
                if (!isset($result[$s][$sd])) $result[$s][$sd] = [];
                $result[$s][$sd][] = $row['code_etudiant'];
            }
            sendJSON($result);

        case 'addAccuse':
            $db = getDB();
            $body = getBody();
            if (empty($body['session_nom']) || empty($body['sous_dossier_nom']) || empty($body['code'])) {
                sendError('Paramètres manquants');
            }
            $stmt = $db->prepare("INSERT IGNORE INTO accuses_tp (session_nom, sous_dossier_nom, code_etudiant) VALUES (?, ?, ?)");
            $stmt->execute([$body['session_nom'], $body['sous_dossier_nom'], $body['code']]);
            sendJSON(['ok' => true]);

        // ══════════════════════════════════════
        // CHARGEMENT GLOBAL (un seul appel)
        // ══════════════════════════════════════
        case 'loadAll':
            $db = getDB();
            $mode = $_GET['mode'] ?? 'affermissement';

            // Config
            $stmt = $db->query("SELECT cle, valeur FROM config");
            $configRows = $stmt->fetchAll();
            $config = [];
            foreach ($configRows as $r) $config[$r['cle']] = $r['valeur'];

            // Encadrants
            $stmt = $db->query("SELECT prenom FROM encadrants ORDER BY prenom");
            $encadrants = $stmt->fetchAll(PDO::FETCH_COLUMN);

            // Promo active
            $stmt = $db->query("SELECT nom FROM promos WHERE est_active = 1 LIMIT 1");
            $promoActive = $stmt->fetchColumn() ?: '';

            // Promos
            $stmt = $db->query("SELECT nom FROM promos ORDER BY id");
            $promos = $stmt->fetchAll(PDO::FETCH_COLUMN);

            // Étudiants
            $stmt = $db->prepare("SELECT * FROM etudiants WHERE mode = ? ORDER BY nom, prenom");
            $stmt->execute([$mode === 'cote' ? 'affermissement' : $mode]);
            $etudiants = $stmt->fetchAll();
            foreach ($etudiants as &$e) {
                $e['promos'] = $e['promos'] ? json_decode($e['promos'], true) : [];
            }

            // Sessions présences
            $sessMode = ($mode === 'cote') ? 'affermissement' : $mode;
            $stmt = $db->prepare("SELECT nom FROM sessions WHERE mode = ? ORDER BY ordre, id");
            $stmt->execute([$sessMode]);
            $sessions = $stmt->fetchAll(PDO::FETCH_COLUMN);

            // Sessions cotes (avec sous-dossiers)
            $stmt = $db->query("SELECT s.id, s.nom FROM sessions s WHERE s.mode = 'cote' ORDER BY s.ordre, s.id");
            $sessionsCottes = $stmt->fetchAll();
            foreach ($sessionsCottes as &$sc) {
                $stmt2 = $db->prepare("SELECT nom FROM sous_dossiers WHERE session_id = ? ORDER BY ordre, id");
                $stmt2->execute([$sc['id']]);
                $sc['sous'] = $stmt2->fetchAll(PDO::FETCH_COLUMN);
                unset($sc['id']);
            }

            // Présences
            $stmt = $db->prepare("SELECT session_nom, code_etudiant, date_presence, encadrant, promo FROM presences WHERE mode = ?");
            $stmt->execute([$sessMode]);
            $presencesRows = $stmt->fetchAll();
            $historique = [];
            foreach ($presencesRows as $row) {
                $s = $row['session_nom'];
                if (!isset($historique[$s])) $historique[$s] = [];
                $historique[$s][] = [
                    'code'      => $row['code_etudiant'],
                    'date'      => $row['date_presence'],
                    'encadrant' => $row['encadrant'],
                    'promo'     => $row['promo']
                ];
            }

            // Cotes
            $stmt = $db->query("SELECT session_nom, sous_dossier_nom, code_etudiant, cote, session_active FROM cotes");
            $cotesRows = $stmt->fetchAll();
            $cotes = [];
            foreach ($cotesRows as $row) {
                $s  = $row['session_nom'];
                $sd = $row['sous_dossier_nom'];
                if (!isset($cotes[$s])) $cotes[$s] = [];
                if (!isset($cotes[$s][$sd])) $cotes[$s][$sd] = [];
                $cotes[$s][$sd][] = [
                    'code'    => $row['code_etudiant'],
                    'cote'    => $row['cote'],
                    'session' => $row['session_active']
                ];
            }

            // Accusés
            $stmt = $db->query("SELECT session_nom, sous_dossier_nom, code_etudiant FROM accuses_tp");
            $accusesRows = $stmt->fetchAll();
            $accuses = [];
            foreach ($accusesRows as $row) {
                $s  = $row['session_nom'];
                $sd = $row['sous_dossier_nom'];
                if (!isset($accuses[$s])) $accuses[$s] = [];
                if (!isset($accuses[$s][$sd])) $accuses[$s][$sd] = [];
                $accuses[$s][$sd][] = $row['code_etudiant'];
            }

            sendJSON([
                'config'         => $config,
                'encadrants'     => $encadrants,
                'promoActive'    => $promoActive,
                'promos'         => $promos,
                'etudiants'      => $etudiants,
                'sessions'       => $sessions,
                'sessionsCotes'  => $sessionsCottes,
                'historique'     => $historique,
                'cotesData'      => $cotes,
                'accuseTPData'   => $accuses,
            ]);
            break;

        default:
            sendError('Action inconnue : ' . $action, 404);
    }
} catch (PDOException $e) {
    sendError('Erreur base de données : ' . $e->getMessage(), 500);
} catch (Exception $e) {
    sendError('Erreur serveur : ' . $e->getMessage(), 500);
}
