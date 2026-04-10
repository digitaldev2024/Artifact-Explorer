#!/bin/bash
set -e
export PORT=3000
export BASE_PATH=/dashboard/
pnpm --filter @workspace/dashboard run build
