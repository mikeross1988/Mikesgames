#!/bin/bash
# Run htmlfixer tests against a game file. Usage: ./run-v40-tests.sh [path-to-html]
set -u
FILE="${1:-/workspace/htmlfixer/bug-fixer-v4.0.html}"
DIR=/workspace/kelly/tests
OUT="${2:-/tmp/htmlfixer-test-out.txt}"
: > "$OUT"
fail=0
# Existing suite first, then v4.0 tests
for t in \
  htmlfixer_tolerant_test.mjs \
  htmlfixer_explain_test.mjs \
  htmlfixer_hints_test.mjs \
  htmlfixer_win_test.mjs \
  htmlfixer_text_test.mjs \
  htmlfixer_answers_test.mjs \
  htmlfixer_v40_packs_test.mjs \
  htmlfixer_v40_css_test.mjs \
  htmlfixer_v40_js_test.mjs \
  htmlfixer_v40_security_test.mjs
do
  echo "===== $t =====" | tee -a "$OUT"
  node "$DIR/$t" "$FILE" >> "$OUT" 2>&1
  ec=$?
  echo "exit:$ec" | tee -a "$OUT"
  # print the file's new chunk
  tail -n +1 "$OUT" | awk -v t="===== $t =====" 'p; $0==t{p=1}' | tail -n +2
  if [ $ec -ne 0 ]; then fail=1; fi
  echo | tee -a "$OUT"
done
if [ $fail -ne 0 ]; then echo "SUITE RED"; else echo "SUITE GREEN"; fi
exit $fail
