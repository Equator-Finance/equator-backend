#!/bin/sh
set -e

echo "Deploying Prisma database migrations..."
npx prisma migrate deploy

echo "Starting Equator application..."
exec "$@"
