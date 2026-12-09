#!/usr/bin/env bash
# One command: build then run the full suite. Prints PASS/FAIL counts. Usage: ./run-tests.sh [--no-build]
set -uo pipefail
cd "$(dirname "$0")"
mkdir -p test-results
if [[ "${1:-}" != "--no-build" ]]; then ./build.sh >/dev/null 2>&1 || echo "(build failed or not ready yet)"; fi
node --test --no-warnings tests/*.test.ts > test-results/latest.txt 2>&1
code=$?
tail -n 12 test-results/latest.txt | grep -E "^(ℹ|#) (tests|pass|fail)" || true
grep -E "^not ok|^\s+not ok" test-results/latest.txt | head -20
[[ $code -eq 0 ]] && echo "SUITE GREEN" || echo "SUITE RED"
exit $code
