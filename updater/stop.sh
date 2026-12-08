#!/usr/bin/env bash
cd "$(dirname "$0")" && [ -f loop.pid ] && kill "$(cat loop.pid)" 2>/dev/null && rm -f loop.pid && echo stopped || echo "not running"
