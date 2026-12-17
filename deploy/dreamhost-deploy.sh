#!/usr/bin/env bash
set -euo pipefail
export PATH=/usr/local/php84/bin:$PATH
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

# Adjust these paths to match your DreamHost VPS directories
REPO_DIR="$HOME/remitward-repo"
API_DIR="$HOME/api.remitward.com"
WEB_DIR="$HOME/remitward.com"

echo "==> Pulling latest main branch..."
cd "$REPO_DIR"
git fetch origin main
git reset --hard origin/main

echo "==> Building backend dependencies & caching Laravel config..."
rsync -av --delete \
  --exclude='.env' \
  --exclude='storage/' \
  --exclude='vendor/' \
  "$REPO_DIR/backend/" "$API_DIR/"

cd "$API_DIR"
php ~/composer install --no-dev --optimize-autoloader --no-interaction
php artisan migrate --force
php artisan storage:link || true
php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan queue:restart

echo "==> Building frontend production bundle..."
cd "$REPO_DIR/frontend"
npm ci
npm run build
rsync -av --delete "$REPO_DIR/frontend/dist/" "$WEB_DIR/"

echo "==> Deployment complete!"