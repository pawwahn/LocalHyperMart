#!/bin/bash
set -euo pipefail
echo '--- vendor index ---'
docker exec hlm-qa-web-1 cat /usr/share/nginx/html/vendor/index.html
echo
echo '--- public master item ---'
curl -s "https://qa.koyakart.com/api/v1/catalog/master-items/a690f797-5409-4a96-b1a3-ec8a700a7df0"
echo
echo '--- public master search ---'
curl -s "https://qa.koyakart.com/api/v1/catalog/master-items?page=0&size=1&q=P-100006694"
echo
