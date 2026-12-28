#!/bin/sh
# Runs the headless races for every circuit at once.
cd "$(dirname "$0")" || exit 1
fail=0; pids=""
for t in sereia kaldmoor halcyon; do node sim.js "$t" & pids="$pids $!"; done
node keys.js & pids="$pids $!"
for p in $pids; do wait "$p" || fail=1; done
exit $fail
