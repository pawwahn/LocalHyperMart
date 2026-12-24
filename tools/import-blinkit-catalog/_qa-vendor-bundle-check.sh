#!/bin/bash
set -euo pipefail
echo '--- vendor assets ---'
docker exec hlm-qa-web-1 ls /usr/share/nginx/html/vendor/assets | grep '^index-'
echo '--- productCode count ---'
docker exec hlm-qa-web-1 sh -c "grep -o productCode /usr/share/nginx/html/vendor/assets/index-*.js | wc -l"
echo '--- ID render snippet ---'
docker exec hlm-qa-web-1 sh -c "grep -o '.\{40\}productCode.\{40\}' /usr/share/nginx/html/vendor/assets/index-*.js | head"
echo '--- catalog ---'
docker ps --filter name=hlm-qa-catalog --format '{{.Names}} {{.Status}}'
