#!/bin/sh
# Runs the headless races and the keyboard driver for every circuit at once.
cd "$(dirname "$0")" || exit 1
fail=0; pids=""
for t in sereia kaldmoor halcyon qasr vetrano luma; do
  node sim.js "$t" & pids="$pids $!"
  node keys.js "$t" & pids="$pids $!"
done
for p in $pids; do wait "$p" || fail=1; done
exit $fail
