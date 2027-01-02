<?php
declare(strict_types=1);

@ini_set('memory_limit', '256M');

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

$dataDir = __DIR__ . '/data';
$dbFile = $dataDir . '/db.json';

if (!is_dir($dataDir)) {
    mkdir($dataDir, 0755, true);
}

function defaultDb(): array {
    return [
        'participants' => ['Участник 1', 'Участник 2', 'Участник 3', 'Участник 4', 'Участник 5', 'Участник 6', 'Участник 7'],
        'adminPassword' => '9098',
        'status' => 'open',
        'votes' => new stdClass(),
        'categories' => [
            [
                'id' => 'arrival',
                'name' => 'Завоз года',
                'desc' => 'Главный завоз этого года.',
                'negative' => false,
                'cover' => '',
                'nominees' => [
                    ['id' => 'a1', 'name' => 'Номинант А', 'desc' => 'Описание или контекст момента', 'image' => ''],
                    ['id' => 'a2', 'name' => 'Номинант Б', 'desc' => 'Описание или контекст момента', 'image' => ''],
                    ['id' => 'a3', 'name' => 'Номинант В', 'desc' => 'Описание или контекст момента', 'image' => '']
                ]
            ],
            [
                'id' => 'music',
                'name' => 'Муз. вкус года',
                'desc' => 'Чей музыкальный вкус оказался самым мощным?',
                'negative' => false,
                'cover' => '',
                'nominees' => [
                    ['id' => 'm1', 'name' => 'Номинант А', 'desc' => 'Артист, альбом или плейлист', 'image' => ''],
                    ['id' => 'm2', 'name' => 'Номинант Б', 'desc' => 'Артист, альбом или плейлист', 'image' => '']
                ]
            ],
            [
                'id' => 'joke',
                'name' => 'Шутка года',
                'desc' => 'Та самая шутка, которая переживёт этот год.',
                'negative' => false,
                'cover' => '',
                'nominees' => [
                    ['id' => 'j1', 'name' => 'Номинант А', 'desc' => 'Опишите шутку', 'image' => ''],
                    ['id' => 'j2', 'name' => 'Номинант Б', 'desc' => 'Опишите шутку', 'image' => '']
                ]
            ],
            [
                'id' => 'shame',
                'name' => 'Позорник года',
                'desc' => 'Кому достанется сомнительная честь стать Позорником года?',
                'negative' => true,
                'cover' => '',
                'nominees' => [
                    ['id' => 'p1', 'name' => 'Номинант А', 'desc' => 'Описание', 'image' => ''],
                    ['id' => 'p2', 'name' => 'Номинант Б', 'desc' => 'Описание', 'image' => '']
                ]
            ],
            [
                'id' => 'participant',
                'name' => 'Участник года',
                'desc' => 'Кого из участников больше всего стоит отметить в этом году?',
                'negative' => false,
                'cover' => '',
                'nominees' => []
            ]
        ]
    ];
}

function respond(int $code, array $payload): void {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    http_response_code($code);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function withDb(string $dbFile, bool $write, callable $fn) {
    if (!$write && !file_exists($dbFile)) {
        $db = defaultDb();
        $db['votes'] = [];
        return $fn($db);
    }
    $fp = fopen($dbFile, 'c+');
    if (!$fp) {
        respond(500, ['ok' => false, 'error' => 'Не удалось открыть файл базы данных']);
    }
    if (!flock($fp, $write ? LOCK_EX : LOCK_SH)) {
        fclose($fp);
        respond(500, ['ok' => false, 'error' => 'Не удалось заблокировать базу данных']);
    }

    $raw = stream_get_contents($fp);
    $db = $raw ? json_decode($raw, true) : null;
    if (!is_array($db)) {
        $db = defaultDb();
        $db['votes'] = [];
    }
    if (!isset($db['votes']) || !is_array($db['votes'])) {
        $db['votes'] = [];
    }
    if (!isset($db['participants']) || !is_array($db['participants'])) {
        $db['participants'] = defaultDb()['participants'];
    }
    if (!isset($db['categories']) || !is_array($db['categories'])) {
        $db['categories'] = defaultDb()['categories'];
    }
    if (!isset($db['adminPassword']) || $db['adminPassword'] === '') {
        $db['adminPassword'] = '9098';
    }
    if (!isset($db['status'])) {
        $db['status'] = 'open';
    }

    $result = $fn($db);

    if ($write) {
        // Keep votes as JSON object even when empty
        $toSave = $db;
        if (empty($toSave['votes'])) {
            $toSave['votes'] = new stdClass();
        }
        $encoded = json_encode($toSave, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($encoded === false) {
            flock($fp, LOCK_UN);
            fclose($fp);
            respond(500, ['ok' => false, 'error' => 'Ошибка сериализации базы данных']);
        }
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, $encoded);
        fflush($fp);
    }

    flock($fp, LOCK_UN);
    fclose($fp);
    return $result;
}

function imgRef(string $dataUri, array $params): string {
    if (!preg_match('#^data:image/(?:png|jpeg|jpg|webp|gif);base64,#', $dataUri)) {
        return $dataUri;
    }
    return 'api.php?' . http_build_query($params + ['h' => substr(md5($dataUri), 0, 8)]);
}

function stripPublicImages(array $categories): array {
    foreach ($categories as &$c) {
        $cid = (string)($c['id'] ?? '');
        if (!empty($c['cover']) && is_string($c['cover'])) {
            $c['cover'] = imgRef($c['cover'], ['action' => 'img', 'cat' => $cid]);
        }
        if (!empty($c['nominees']) && is_array($c['nominees'])) {
            foreach ($c['nominees'] as &$n) {
                $nid = (string)($n['id'] ?? '');
                if (!empty($n['image']) && is_string($n['image'])) {
                    $n['image'] = imgRef($n['image'], ['action' => 'img', 'cat' => $cid, 'nom' => $nid]);
                }
            }
            unset($n);
        }
    }
    unset($c);
    return array_values($categories);
}

function restoreDataUriImages(array $newCats, array $oldCats): array {
    $oldCovers = [];
    $oldNomImgs = [];
    foreach ($oldCats as $oc) {
        $cid = (string)($oc['id'] ?? '');
        if ($cid !== '' && !empty($oc['cover']) && is_string($oc['cover'])) {
            $oldCovers[$cid] = $oc['cover'];
        }
        foreach (($oc['nominees'] ?? []) as $on) {
            $nid = (string)($on['id'] ?? '');
            if ($cid !== '' && $nid !== '' && !empty($on['image']) && is_string($on['image'])) {
                $oldNomImgs[$cid . "\0" . $nid] = $on['image'];
            }
        }
    }
    foreach ($newCats as &$c) {
        $cid = (string)($c['id'] ?? '');
        if (isset($c['cover']) && is_string($c['cover']) && strpos($c['cover'], 'api.php?action=img') === 0) {
            $c['cover'] = $oldCovers[$cid] ?? '';
        }
        if (!empty($c['nominees']) && is_array($c['nominees'])) {
            foreach ($c['nominees'] as &$n) {
                $nid = (string)($n['id'] ?? '');
                if (isset($n['image']) && is_string($n['image']) && strpos($n['image'], 'api.php?action=img') === 0) {
                    $n['image'] = $oldNomImgs[$cid . "\0" . $nid] ?? '';
                }
            }
            unset($n);
        }
    }
    unset($c);
    return array_values($newCats);
}

function publicView(array $db, string $user = ''): array {
    $closed = ($db['status'] === 'closed');
    $votedNames = array_keys($db['votes']);
    $userVotes = ($user !== '' && isset($db['votes'][$user]) && is_array($db['votes'][$user]))
        ? $db['votes'][$user]
        : null;

    return [
        'participants' => array_values($db['participants']),
        'status' => $db['status'],
        'categories' => stripPublicImages($db['categories']),
        'votedNames' => array_values($votedNames),
        'votedCount' => count($votedNames),
        'myVotes' => $userVotes ?: new stdClass(),
        'votes' => $closed ? (empty($db['votes']) ? new stdClass() : $db['votes']) : new stdClass()
    ];
}

function adminView(array $db): array {
    return [
        'participants' => array_values($db['participants']),
        'status' => $db['status'],
        'categories' => array_values($db['categories']),
        'votedNames' => array_values(array_keys($db['votes'])),
        'votedCount' => count($db['votes']),
        'votes' => empty($db['votes']) ? new stdClass() : $db['votes']
    ];
}

$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET' && $action === 'img') {
    $catId = trim((string)($_GET['cat'] ?? ''));
    $nomId = trim((string)($_GET['nom'] ?? ''));
    $raw = withDb($dbFile, false, function (array $db) use ($catId, $nomId) {
        foreach ($db['categories'] as $c) {
            if ((string)($c['id'] ?? '') !== $catId) {
                continue;
            }
            if ($nomId === '') {
                return (string)($c['cover'] ?? '');
            }
            foreach (($c['nominees'] ?? []) as $n) {
                if ((string)($n['id'] ?? '') === $nomId) {
                    return (string)($n['image'] ?? '');
                }
            }
            return '';
        }
        return '';
    });
    if (!preg_match('#^data:(image/(?:png|jpeg|jpg|webp|gif));base64,(.+)$#s', $raw, $m)) {
        respond(404, ['ok' => false, 'error' => 'Изображение не найдено']);
    }
    $bytes = base64_decode($m[2], true);
    if ($bytes === false) {
        respond(404, ['ok' => false, 'error' => 'Некорректное изображение']);
    }
    $mime = ($m[1] === 'image/jpg') ? 'image/jpeg' : $m[1];
    header('Content-Type: ' . $mime);
    header('Cache-Control: public, max-age=31536000, immutable');
    header('Content-Length: ' . strlen($bytes));
    echo $bytes;
    exit;
}

if ($method === 'GET' && ($action === '' || $action === 'public')) {
    $user = trim((string)($_GET['user'] ?? ''));
    $data = withDb($dbFile, false, function (array $db) use ($user) {
        return publicView($db, $user);
    });
    respond(200, ['ok' => true, 'data' => $data]);
}

if ($method !== 'POST') {
    respond(405, ['ok' => false, 'error' => 'Метод не поддерживается']);
}

$bodyRaw = file_get_contents('php://input');
$body = json_decode($bodyRaw ?: '{}', true);
if (!is_array($body)) {
    respond(400, ['ok' => false, 'error' => 'Некорректный JSON']);
}

if ($action === 'vote') {
    $user = trim((string)($body['user'] ?? ''));
    $catId = trim((string)($body['categoryId'] ?? ''));
    $ranking = $body['ranking'] ?? null;

    if ($user === '' || $catId === '' || !is_array($ranking)) {
        respond(400, ['ok' => false, 'error' => 'Не указаны данные голоса']);
    }

    $res = withDb($dbFile, true, function (array &$db) use ($user, $catId, $ranking) {
        if ($db['status'] !== 'open') {
            return ['status' => 403, 'payload' => ['ok' => false, 'error' => 'Голосование закрыто']];
        }
        if (!in_array($user, $db['participants'], true)) {
            return ['status' => 403, 'payload' => ['ok' => false, 'error' => 'Участник не найден в списке']];
        }
        $cat = null;
        foreach ($db['categories'] as $c) {
            if (($c['id'] ?? '') === $catId) {
                $cat = $c;
                break;
            }
        }
        if (!$cat) {
            return ['status' => 404, 'payload' => ['ok' => false, 'error' => 'Номинация не найдена']];
        }
        $validIds = array_map(fn($n) => (string)($n['id'] ?? ''), $cat['nominees'] ?? []);
        $clean = [];
        foreach ($ranking as $id) {
            $sid = (string)$id;
            if (in_array($sid, $validIds, true) && !in_array($sid, $clean, true)) {
                $clean[] = $sid;
            }
        }
        if (!isset($db['votes'][$user]) || !is_array($db['votes'][$user])) {
            $db['votes'][$user] = [];
        }
        $db['votes'][$user][$catId] = $clean;
        return ['status' => 200, 'payload' => ['ok' => true, 'data' => publicView($db, $user)]];
    });
    respond($res['status'], $res['payload']);
}

if ($action === 'admin_login') {
    $pass = (string)($body['password'] ?? '');
    $res = withDb($dbFile, false, function (array $db) use ($pass) {
        if (!hash_equals((string)$db['adminPassword'], $pass)) {
            return ['status' => 403, 'payload' => ['ok' => false, 'error' => 'Неверный пароль']];
        }
        return ['status' => 200, 'payload' => ['ok' => true, 'data' => adminView($db)]];
    });
    respond($res['status'], $res['payload']);
}

if ($action === 'admin_save') {
    $pass = (string)($body['password'] ?? '');
    $res = withDb($dbFile, true, function (array &$db) use ($pass, $body) {
        if (!hash_equals((string)$db['adminPassword'], $pass)) {
            return ['status' => 403, 'payload' => ['ok' => false, 'error' => 'Нет доступа']];
        }
        if (isset($body['participants']) && is_array($body['participants'])) {
            $db['participants'] = array_values(array_filter(array_map(fn($x) => trim((string)$x), $body['participants']), fn($x) => $x !== ''));
        }
        if (isset($body['categories']) && is_array($body['categories'])) {
            $db['categories'] = restoreDataUriImages($body['categories'], $db['categories']);
        }
        if (isset($body['status']) && in_array($body['status'], ['open', 'closed'], true)) {
            $db['status'] = $body['status'];
        }
        if (!empty($body['resetVotes'])) {
            $db['votes'] = [];
        }
        if (isset($body['newPassword']) && trim((string)$body['newPassword']) !== '') {
            $db['adminPassword'] = (string)$body['newPassword'];
        }
        return ['status' => 200, 'payload' => ['ok' => true, 'data' => adminView($db)]];
    });
    respond($res['status'], $res['payload']);
}

if ($action === 'admin_import') {
    $pass = (string)($body['password'] ?? '');
    $imported = $body['db'] ?? null;
    if (!is_array($imported)) {
        respond(400, ['ok' => false, 'error' => 'Не переданы данные для импорта']);
    }
    $res = withDb($dbFile, true, function (array &$db) use ($pass, $imported) {
        if (!hash_equals((string)$db['adminPassword'], $pass)) {
            return ['status' => 403, 'payload' => ['ok' => false, 'error' => 'Нет доступа']];
        }
        if (isset($imported['participants']) && is_array($imported['participants'])) {
            $db['participants'] = array_values(array_filter(array_map(fn($x) => trim((string)$x), $imported['participants']), fn($x) => $x !== ''));
        }
        if (isset($imported['categories']) && is_array($imported['categories'])) {
            $db['categories'] = restoreDataUriImages($imported['categories'], $db['categories']);
        }
        if (isset($imported['status']) && in_array($imported['status'], ['open', 'closed'], true)) {
            $db['status'] = $imported['status'];
        }
        if (isset($imported['votes']) && is_array($imported['votes'])) {
            $db['votes'] = $imported['votes'];
        }
        if (isset($imported['adminPassword']) && trim((string)$imported['adminPassword']) !== '') {
            $db['adminPassword'] = (string)$imported['adminPassword'];
        }
        return ['status' => 200, 'payload' => ['ok' => true, 'data' => adminView($db)]];
    });
    respond($res['status'], $res['payload']);
}

respond(400, ['ok' => false, 'error' => 'Неизвестное действие']);
