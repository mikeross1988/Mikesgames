#!/usr/bin/env bash
# Run the full Node test suite (TypeScript via Node's type stripping).
# Usage:
#   ./run-tests.sh          run tests, write test-results/latest.txt
#   ./run-tests.sh --lock   relock tests/ after Mike approves new tests
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

LOCK_FILE="$ROOT/tests.lock"
RESULTS_DIR="$ROOT/test-results"
RESULTS_FILE="$RESULTS_DIR/latest.txt"
TESTS_DIR="$ROOT/tests"

hash_tests() {
  if [[ ! -d "$TESTS_DIR" ]]; then
    echo "missing-tests-dir"
    return
  fi
  find "$TESTS_DIR" -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | awk '{print $1}'
}

if [[ "${1:-}" == "--lock" ]]; then
  HASH="$(hash_tests)"
  printf '%s\n' "$HASH" > "$LOCK_FILE"
  echo "Locked tests/ at sha256 $HASH"
  echo "Wrote $LOCK_FILE"
  exit 0
fi

if [[ "${1:-}" != "" ]]; then
  echo "Unknown argument: $1" >&2
  echo "Usage: ./run-tests.sh [--lock]" >&2
  exit 2
fi

CURRENT="$(hash_tests)"
LOCK_OK=1
if [[ ! -f "$LOCK_FILE" ]]; then
  LOCK_OK=0
  cat <<'WARN'

!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
WARNING: tests.lock is missing.
The tests folder is not locked. After Mike approves the tests,
run:  ./run-tests.sh --lock
!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!

WARN
else
  LOCKED="$(tr -d '[:space:]' < "$LOCK_FILE")"
  if [[ "$CURRENT" != "$LOCKED" ]]; then
    LOCK_OK=0
    cat <<WARN

!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
WARNING: tests/ have CHANGED since tests.lock was written.
Do not edit or weaken tests to make them pass.

  locked:  $LOCKED
  current: $CURRENT

If Mike approved the new tests, relock with:
  ./run-tests.sh --lock
!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!

WARN
  fi
fi

mkdir -p "$RESULTS_DIR"
TIMESTAMP="$(date '+%Y-%m-%d %H:%M:%S %Z')"

set +e
OUTPUT="$(node --test --no-warnings tests/*.test.ts 2>&1)"
CODE=$?
set -e

count_line() {
  local key="$1"
  printf '%s\n' "$OUTPUT" | sed -n -E "s/^[#ℹ][[:space:]]+${key}[[:space:]]+([0-9]+).*/\1/p" | tail -n 1
}
PASS_LINE="$(count_line pass)"
FAIL_LINE="$(count_line fail)"
TEST_LINE="$(count_line tests)"
PASS_N="${PASS_LINE:-?}"
FAIL_N="${FAIL_LINE:-?}"
TEST_N="${TEST_LINE:-?}"

if [[ "$CODE" -eq 0 ]]; then
  STATUS="PASS"
  SUMMARY="PASS: $PASS_N passed, $FAIL_N failed ($TEST_N tests)"
else
  STATUS="FAIL"
  SUMMARY="FAIL: $PASS_N passed, $FAIL_N failed ($TEST_N tests)  exit $CODE"
fi

{
  echo "game-kit test run"
  echo "timestamp: $TIMESTAMP"
  echo "status: $STATUS"
  echo "exit_code: $CODE"
  echo "tests_hash: $CURRENT"
  echo "lock_ok: $LOCK_OK"
  echo "summary: $SUMMARY"
  echo "----------------"
  printf '%s\n' "$OUTPUT"
} | tee "$RESULTS_FILE"

echo
echo "$SUMMARY"
echo "Wrote $RESULTS_FILE"
exit "$CODE"
