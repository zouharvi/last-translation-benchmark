<?php
$target_base = 'https://quest.ms.mff.cuni.cz/ltb/';

$clean_uri = preg_replace('#^/ltb/#', '/', $_SERVER['REQUEST_URI']);
$path = rawurldecode(explode('?', $clean_uri, 2)[0]);
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// Drop obvious bot/scanner probes locally so they don't trip upstream CrowdSec
if (
    strpos($path, '..') !== false ||
    strpos($path, '/.') !== false ||
    strpos($path, "\0") !== false ||
    preg_match('/([)\]]|\xef\xbc\x89|\xe3\x80\x91)$/', $path) ||
    ($path === '/api/llm' && $method !== 'POST') ||
    preg_match('/\.(php\d?|phtml|phar|aspx?|jspx?|cgi|pl|py|sh|env|ini|toml|ya?ml|conf|cfg|config|sql|sqlite\d?|bak|old|swp|log|map)$/i', $path) ||
    preg_match('#^/(wp-[a-z0-9_.-]+|wordpress|phpmyadmin|pma|myadmin|adminer|cgi-bin|vendor|node_modules|actuator|server-status|server-info|jenkins|grafana|solr|boaform|HNAP1|owa|autodiscover|graphql|llms\.txt|sitemap[^/]*\.xml|zzprobe[a-z0-9_-]*)(/|$)#i', $path) ||
    preg_match('#^/(v1|api/v1|api/(models|tags|pricing|status|config|settings|env|graphql|public-dashboard))(/|$)#i', $path) ||
    preg_match('#^/(signin|sign-in|login|log-in|signup|sign-up|register|join|account|my-account|myaccount|auth|user|users|terms|terms\.html|terms-of-service|terms-of-use|tos|legal|license|faq|about|about\.html|rules\.html|models|leadboard|eval|rankings)(/|$)#i', $path) ||
    preg_match('#^/assets/(fonts|logos/cache)/#i', $path)
) {
    http_response_code(404);
    die('Not Found');
}

$target_url = $target_base . ltrim($clean_uri, '/');

$ch = curl_init($target_url);
curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $method);

$headers = [];
$strip_req_headers = ['host', 'accept-encoding', 'connection'];

foreach ($_SERVER as $k => $v) {
    if (strpos($k, 'HTTP_') === 0) {
        $name = str_replace('_', '-', substr($k, 5));
        if (in_array(strtolower($name), $strip_req_headers))
            continue;
        $headers[] = "$name: $v";
    } elseif ($k === 'CONTENT_TYPE') {
        $headers[] = "Content-Type: $v";
    }
}
curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);

if (in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'])) {
    $body = file_get_contents('php://input');
    if (!empty($body))
        curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
}

curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_HEADER, true);
curl_setopt($ch, CURLOPT_FOLLOWLOCATION, false);
curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);
curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 2);
curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 5);
curl_setopt($ch, CURLOPT_TIMEOUT, 120);

$response = curl_exec($ch);
$http_code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$header_size = curl_getinfo($ch, CURLINFO_HEADER_SIZE);

// curl_close is omitted; object lifecycle is handled by PHP garbage collection.

if ($response === false || in_array($http_code, [502, 503, 504], true)) {
    http_response_code(503);
    header('Content-Type: text/html; charset=utf-8');
    die('<html><body><h1>The Last Translation Benchmark server is down temporarily, please try again in 4 hours.</h1></body></html>');
}

http_response_code($http_code);

$res_headers = explode("\r\n", substr($response, 0, $header_size));
$strip_res_headers = ['transfer-encoding', 'connection', 'content-encoding'];

foreach ($res_headers as $hdr) {
    $hdr = trim($hdr);
    if (empty($hdr) || preg_match('#^HTTP/(1\.0|1\.1|2|3)\s+\d{3}#i', $hdr))
        continue;

    $parts = explode(':', $hdr, 2);
    if (count($parts) === 2) {
        $name = strtolower(trim($parts[0]));
        if (in_array($name, $strip_res_headers))
            continue;
        header($hdr, true);
    }
}

echo substr($response, $header_size);
?>
