#!/usr/bin/env bash
set -euo pipefail

# Store credentials securely in ~/.my.cnf (chmod 600) so passwords never appear in crontab or process lists
BACKUP_DIR="$HOME/backups/remitward-mysql"
DB_NAME="remitward_prod"
RETENTION_DAYS=14
TIMESTAMP=$(date +"%Y-%m-%d_%H-%M-%S")

mkdir -p "$BACKUP_DIR"
mysqldump --no-tablespaces --single-transaction --quick --routines "$DB_NAME" | gzip > "$BACKUP_DIR/${DB_NAME}_${TIMESTAMP}.sql.gz"
find "$BACKUP_DIR" -type f -name "*.sql.gz" -mtime +"$RETENTION_DAYS" -delete